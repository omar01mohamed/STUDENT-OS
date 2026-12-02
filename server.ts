import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { z } from 'zod';
import {
  adjustDailySchedule,
  generateDailySchedule,
  parseNaturalLanguageTask,
  suggestTaskPriorities,
} from './src/lib/gemini.ts';
import { type AuthRequest, requireAuth } from './src/middleware/auth.ts';
import { createPerUserRateLimiter } from './src/middleware/rateLimit.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dateStrSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const timeStrSchema = z.string().regex(/^\d{2}:\d{2}$/);

const AI_MAX_REQUESTS_PER_MINUTE = 15;
const AI_MAX_RECORDS_PER_COLLECTION = 30;
const AI_MAX_TEXT_INPUT_CHARS = 1000;
const AI_MAX_RAW_TEXT_CHARS = 2000;

async function createServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'MY DAY AI',
      storage: 'indexeddb',
      aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  const aiRateLimiter = createPerUserRateLimiter({
    windowMs: 60_000,
    maxRequests: AI_MAX_REQUESTS_PER_MINUTE,
    errorMessage: 'Too many AI requests. Please wait a minute before trying again.',
  });

  app.post('/api/ai/parse-task', requireAuth, aiRateLimiter, async (req: AuthRequest, res) => {
    const bodySchema = z.object({
      consentGranted: z.literal(true),
      input: z
        .string()
        .max(AI_MAX_RAW_TEXT_CHARS)
        .transform((val) => val.trim())
        .pipe(z.string().min(2).max(AI_MAX_TEXT_INPUT_CHARS)),
      todayDate: dateStrSchema,
      language: z.enum(['en', 'ar']).default('en'),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid or non-consented natural language task request.' });
      return;
    }
    try {
      const result = await parseNaturalLanguageTask(
        parsed.data.input,
        parsed.data.todayDate,
        parsed.data.language
      );
      res.json(result);
    } catch (error) {
      console.error('POST /api/ai/parse-task error:', error);
      res.status(500).json({ error: 'AI task parsing failed.' });
    }
  });

  app.post('/api/ai/prioritize', requireAuth, aiRateLimiter, async (req: AuthRequest, res) => {
    const bodySchema = z.object({
      consentGranted: z.literal(true),
      todayDate: dateStrSchema,
      language: z.enum(['en', 'ar']).default('en'),
      tasks: z
        .array(
          z.object({
            id: z.string().max(120),
            title: z.string().max(200),
            priority: z.string().max(32),
            dueDate: z.string().max(32).nullable(),
            durationMinutes: z.number().int().min(1).max(480),
            category: z.string().max(40),
            goalTitle: z.string().max(180).nullable(),
            isScheduled: z.boolean().optional(),
          })
        )
        .max(AI_MAX_RECORDS_PER_COLLECTION),
      goals: z
        .array(
          z.object({
            id: z.string().max(120),
            title: z.string().max(180),
            timeframe: z.string().max(32),
            currentValue: z.number().int().min(0),
            targetValue: z.number().int().min(1),
          })
        )
        .max(AI_MAX_RECORDS_PER_COLLECTION)
        .default([]),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid or non-consented prioritization request.' });
      return;
    }
    try {
      const result = await suggestTaskPriorities(
        parsed.data.tasks,
        parsed.data.goals,
        parsed.data.todayDate,
        parsed.data.language
      );
      res.json(result);
    } catch (error) {
      console.error('POST /api/ai/prioritize error:', error);
      res.status(500).json({ error: 'AI prioritization failed.' });
    }
  });

  app.post(
    '/api/ai/generate-schedule',
    requireAuth,
    aiRateLimiter,
    async (req: AuthRequest, res) => {
      const bodySchema = z.object({
        consentGranted: z.literal(true),
        date: dateStrSchema,
        workdayStart: timeStrSchema,
        workdayEnd: timeStrSchema,
        planningStyle: z.enum(['deep_work', 'balanced', 'sprint']),
        preferredBreakMinutes: z.number().int().min(5).max(60),
        language: z.enum(['en', 'ar']).default('en'),
        tasks: z
          .array(
            z.object({
              id: z.string().max(120),
              title: z.string().max(200),
              priority: z.string().max(32),
              durationMinutes: z.number().int().min(1).max(480),
              dueDate: z.string().max(32).nullable(),
              category: z.string().max(40),
            })
          )
          .max(AI_MAX_RECORDS_PER_COLLECTION),
        existingBlocks: z
          .array(
            z.object({
              title: z.string().max(200),
              startTime: timeStrSchema,
              endTime: timeStrSchema,
              blockType: z.string().max(32),
            })
          )
          .max(AI_MAX_RECORDS_PER_COLLECTION)
          .default([]),
        habits: z
          .array(z.object({ name: z.string().max(120) }))
          .max(AI_MAX_RECORDS_PER_COLLECTION)
          .default([]),
      });
      const parsed = bodySchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid or non-consented schedule generation request.' });
        return;
      }
      try {
        const result = await generateDailySchedule(parsed.data);
        res.json(result);
      } catch (error) {
        console.error('POST /api/ai/generate-schedule error:', error);
        res.status(500).json({ error: 'AI schedule generation failed.' });
      }
    }
  );

  app.post('/api/ai/adjust-schedule', requireAuth, aiRateLimiter, async (req: AuthRequest, res) => {
    const bodySchema = z.object({
      consentGranted: z.literal(true),
      date: dateStrSchema,
      instruction: z
        .string()
        .max(AI_MAX_RAW_TEXT_CHARS)
        .transform((val) => val.trim())
        .pipe(z.string().min(3).max(AI_MAX_TEXT_INPUT_CHARS)),
      workdayStart: timeStrSchema,
      workdayEnd: timeStrSchema,
      language: z.enum(['en', 'ar']).default('en'),
      currentBlocks: z
        .array(
          z.object({
            id: z.string().max(120),
            taskId: z.string().max(120).nullable(),
            title: z.string().max(200),
            blockType: z.string().max(32),
            startTime: timeStrSchema,
            endTime: timeStrSchema,
            isCompleted: z.boolean(),
          })
        )
        .max(AI_MAX_RECORDS_PER_COLLECTION),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid or non-consented schedule adjustment request.' });
      return;
    }
    try {
      const result = await adjustDailySchedule(parsed.data);
      res.json(result);
    } catch (error) {
      console.error('POST /api/ai/adjust-schedule error:', error);
      res.status(500).json({ error: 'AI schedule adjustment failed.' });
    }
  });

  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const portArgIdx = process.argv.indexOf('--port');
  const cliPort = portArgIdx !== -1 ? Number(process.argv[portArgIdx + 1]) : NaN;
  const PORT =
    Number.isFinite(cliPort) && cliPort > 0
      ? cliPort
      : Number(
          process.env.DEFAULT_APP_PORT ||
            (process.env.NODE_ENV === 'production' ? process.env.PORT : 3000) ||
            3000
        );
  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`MY DAY AI server listening on port ${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start MY DAY AI server:', err);
  process.exit(1);
});
