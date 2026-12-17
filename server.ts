import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  clearGeneratedOutputs,
  controlRecordingJob,
  createRecordingJob,
  getJob,
  getJobOutputFile,
  type StartRecordingPayload,
} from './server/recordingEngine';
import {
  captureSessionScreenshot,
  closeSession,
  hoverElementInSession,
  loadWebsiteSession,
  pickElementFromSession,
  refreshSessionSections,
  reloadSession,
  renderSessionFullPagePreview,
  renderSessionViewportFrame,
  rewindSessionToTop,
  updateSessionViewport,
} from './server/sessionManager';
import { DEFAULT_READINESS, DEFAULT_SCREENSHOT, DEFAULT_VIEWPORT } from './src/lib/sequenceMath';

const PORT = Number(process.env.PORT) || 3000;

async function bootstrap() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'ScrollStudio' });
  });

  // Load website in real Playwright Chromium session & detect sections
  app.post('/api/sessions/load', async (req, res) => {
    try {
      const { url, viewport, readiness, previousSessionId } = req.body || {};
      if (typeof url !== 'string' || !url.trim()) {
        res.status(400).json({ error: 'Please provide a valid HTTP or HTTPS URL.' });
        return;
      }

      const result = await loadWebsiteSession({
        rawUrl: url,
        viewport: viewport || DEFAULT_VIEWPORT,
        readiness: readiness || DEFAULT_READINESS,
        previousSessionId: typeof previousSessionId === 'string' ? previousSessionId : undefined,
      });

      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to load website.',
      });
    }
  });

  app.post('/api/sessions/:id/reload', async (req, res) => {
    try {
      const result = await reloadSession(req.params.id, req.body?.readiness);
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to reload website.',
      });
    }
  });

  app.post('/api/sessions/:id/viewport', async (req, res) => {
    try {
      const viewport = req.body?.viewport;
      if (!viewport || typeof viewport.width !== 'number' || typeof viewport.height !== 'number') {
        res.status(400).json({ error: 'Invalid viewport dimensions.' });
        return;
      }
      const result = await updateSessionViewport(req.params.id, viewport);
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to update viewport.',
      });
    }
  });

  app.post('/api/sessions/:id/sections/refresh', async (req, res) => {
    try {
      const sections = await refreshSessionSections(req.params.id);
      res.json({ sections });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to refresh section detection.',
      });
    }
  });

  app.post('/api/sessions/:id/pick-element', async (req, res) => {
    try {
      const { x, y, scrollY } = req.body || {};
      if (typeof x !== 'number' || typeof y !== 'number') {
        res.status(400).json({ error: 'Invalid element coordinates.' });
        return;
      }
      const section = await pickElementFromSession(
        req.params.id,
        x,
        y,
        typeof scrollY === 'number' ? scrollY : 0
      );
      if (!section) {
        res.status(404).json({ error: 'No selectable element found at that position.' });
        return;
      }
      res.json({ section });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to inspect element.',
      });
    }
  });

  app.post('/api/sessions/:id/hover-element', async (req, res) => {
    try {
      const { x, y, scrollY } = req.body || {};
      if (typeof x !== 'number' || typeof y !== 'number') {
        res.json({ rect: null });
        return;
      }
      const rect = await hoverElementInSession(
        req.params.id,
        x,
        y,
        typeof scrollY === 'number' ? scrollY : 0
      );
      res.json({ rect });
    } catch {
      res.json({ rect: null });
    }
  });

  app.get('/api/sessions/:id/preview-strip', async (req, res) => {
    try {
      const buf = await renderSessionFullPagePreview(req.params.id);
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'no-store');
      res.send(buf);
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'Preview unavailable.',
      });
    }
  });

  app.get('/api/sessions/:id/frame', async (req, res) => {
    try {
      const scrollY = Number(req.query.scrollY || 0);
      const buf = await renderSessionViewportFrame(
        req.params.id,
        Number.isFinite(scrollY) ? scrollY : 0
      );
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'no-store');
      res.send(buf);
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'Viewport frame unavailable.',
      });
    }
  });

  app.post('/api/sessions/:id/rewind', async (req, res) => {
    try {
      const fresh = Boolean(req.body?.fresh || req.query.fresh === '1');
      const result = await rewindSessionToTop(req.params.id, fresh);
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to rewind preview session.',
      });
    }
  });

  app.post('/api/sessions/:id/screenshot', async (req, res) => {
    try {
      const { mode, config, scrollY, section, customRegion } = req.body || {};
      const validModes = ['viewport', 'full-page', 'section', 'custom'];
      if (!validModes.includes(mode)) {
        res.status(400).json({ error: 'Invalid screenshot mode.' });
        return;
      }

      const shotConfig = config || DEFAULT_SCREENSHOT;
      const result = await captureSessionScreenshot({
        sessionId: req.params.id,
        mode,
        config: shotConfig,
        scrollY: typeof scrollY === 'number' ? scrollY : 0,
        section,
        customRegion,
      });

      const mime = shotConfig.format === 'jpeg' ? 'image/jpeg' : 'image/png';
      res.json({
        id: `shot_${Date.now().toString(36)}`,
        mode,
        format: shotConfig.format === 'jpeg' ? 'jpeg' : 'png',
        width: result.width,
        height: result.height,
        sizeBytes: result.buffer.length,
        dataUrl: `data:${mime};base64,${result.buffer.toString('base64')}`,
        filename: result.filename,
        createdAt: new Date().toISOString(),
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Screenshot capture failed.',
      });
    }
  });

  app.delete('/api/sessions/:id', async (req, res) => {
    await closeSession(req.params.id);
    res.json({ ok: true });
  });

  // Video recording jobs
  app.post('/api/jobs', (req, res) => {
    const body = req.body as Partial<StartRecordingPayload>;
    if (!body || typeof body.url !== 'string' || !body.url.trim()) {
      res.status(400).json({ error: 'A valid website URL is required.' });
      return;
    }
    if (!body.viewport || !body.globalScroll || !Array.isArray(body.sequence) || !body.output) {
      res.status(400).json({ error: 'Incomplete capture configuration payload.' });
      return;
    }

    const jobState = createRecordingJob(body as StartRecordingPayload);
    res.status(201).json(jobState);
  });

  app.get('/api/jobs/:jobId', (req, res) => {
    const job = getJob(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Recording job not found.' });
      return;
    }
    res.json(job.state);
  });

  app.get('/api/jobs/:jobId/events', (req, res) => {
    const job = getJob(req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Recording job not found.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendState = (state: unknown) => {
      res.write(`data: ${JSON.stringify(state)}\n\n`);
    };

    sendState(job.state);

    const onProgress = (state: unknown) => {
      sendState(state);
    };

    job.emitter.on('progress', onProgress);

    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 15000);

    req.on('close', () => {
      clearInterval(keepAlive);
      job.emitter.off('progress', onProgress);
    });
  });

  app.post('/api/jobs/:jobId/control', (req, res) => {
    const action = req.body?.action;
    if (!['pause', 'resume', 'stop', 'cancel'].includes(action)) {
      res.status(400).json({ error: 'Invalid job control action.' });
      return;
    }
    const updated = controlRecordingJob(req.params.jobId, action);
    if (!updated) {
      res.status(404).json({ error: 'Recording job not found.' });
      return;
    }
    res.json(updated);
  });

  app.get('/api/jobs/:jobId/video', (req, res) => {
    const output = getJobOutputFile(req.params.jobId);
    if (!output) {
      res.status(404).json({ error: 'Generated video not found or still processing.' });
      return;
    }

    const stat = fs.statSync(output.filePath);
    const fileSize = stat.size;
    const isDownload = req.query.download === '1';

    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Accept-Ranges', 'bytes');
    if (isDownload) {
      res.setHeader('Content-Disposition', `attachment; filename="${output.filename}"`);
    }

    const range = req.headers.range;
    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
      if (Number.isNaN(start) || start >= fileSize || end >= fileSize || start > end) {
        res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
        return;
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
      res.setHeader('Content-Length', end - start + 1);
      fs.createReadStream(output.filePath, { start, end }).pipe(res);
      return;
    }

    res.setHeader('Content-Length', fileSize);
    fs.createReadStream(output.filePath).pipe(res);
  });

  app.post('/api/outputs/cleanup', (_req, res) => {
    const removed = clearGeneratedOutputs();
    res.json({ removed });
  });

  const resolveBaseUrl = (req: express.Request): string => {
    const configured = process.env.APP_URL?.trim();
    if (configured && configured !== 'MY_APP_URL') {
      return configured.replace(/\/+$/, '');
    }
    const host = req.get('host');
    return host ? `${req.protocol}://${host}` : '';
  };

  app.get('/robots.txt', (req, res) => {
    const base = resolveBaseUrl(req);
    const sitemapLine = base ? `${base}/sitemap.xml` : '/sitemap.xml';
    res
      .type('text/plain')
      .send(`User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${sitemapLine}\n`);
  });

  app.get('/sitemap.xml', (req, res) => {
    const base = resolveBaseUrl(req);
    const loc = base ? `${base}/` : '/';
    res
      .type('application/xml')
      .send(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>${loc}</loc>\n    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n  </url>\n</urlset>\n`
      );
  });

  // Vite dev middleware vs production static assets
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexPath = path.join(distDir, 'index.html');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res) => {
      const base = resolveBaseUrl(req);
      if (base && fs.existsSync(indexPath)) {
        const html = fs
          .readFileSync(indexPath, 'utf8')
          .replace('<!-- CANONICAL_TAG -->', `<link rel="canonical" href="${base}/" />`)
          .replace('<meta property="og:url" content="/" />', `<meta property="og:url" content="${base}/" />`)
          .replaceAll('content="/og-card.png"', `content="${base}/og-card.png"`)
          .replaceAll('"screenshot": "/og-card.png"', `"screenshot": "${base}/og-card.png"`);
        res.type('html').send(html);
        return;
      }
      res.sendFile(indexPath);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ScrollStudio server running on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start ScrollStudio server:', err);
  process.exit(1);
});
