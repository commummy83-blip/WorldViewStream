import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

function createServerAiClient() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }

  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      retryOptions: {
        attempts: 2,
        initialDelay: 0.3,
        maxDelay: 0.5,
      },
    },
  });
}

function extractApiError(err: unknown): { status: number; message: string } {
  if (err && typeof err === 'object') {
    const maybeStatus =
      (err as { status?: number }).status ??
      (err as { statusCode?: number }).statusCode;
    const rawMessage =
      (err as { message?: string }).message ?? 'Failed to initialize Genie 4 session.';

    if (maybeStatus === 403 || rawMessage.includes('PERMISSION_DENIED')) {
      return {
        status: 403,
        message:
          'Permission denied by Gemini API. Ensure a billing-enabled paid GEMINI_API_KEY is configured in Settings > Secrets.',
      };
    }
    if (maybeStatus === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
      return {
        status: 429,
        message:
          'Quota exhausted or paid tier required for Genie 4. Verify your billing-enabled API key in Settings > Secrets.',
      };
    }
    if (maybeStatus === 400 || rawMessage.includes('API_KEY_INVALID')) {
      return {
        status: 400,
        message:
          'Invalid GEMINI_API_KEY. Please verify your API key in Settings > Secrets.',
      };
    }
    return {
      status: typeof maybeStatus === 'number' && maybeStatus >= 400 ? maybeStatus : 500,
      message: rawMessage,
    };
  }
  return { status: 500, message: String(err) };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/genie/session', async (_req, res) => {
    const serverAi = createServerAiClient();
    if (!serverAi) {
      res.status(400).json({
        error:
          'No paid GEMINI_API_KEY is active on the server. Add a billing-enabled API key in Settings > Secrets to launch live Genie 4 worlds.',
      });
      return;
    }

    try {
      const requestOptions = {
        retries: { strategy: 'none' as const },
        timeout_ms: 10000,
      };

      const interaction = await serverAi.interactions.create(
        {
          model: 'models/genie-4',
          api_version: 'v1beta',
        },
        requestOptions,
      );

      const tokenResp = await serverAi.interactions.authTokens.create(
        interaction.id,
        { api_version: 'v1beta' },
        requestOptions,
      );

      res.json({
        interactionId: interaction.id,
        authToken: tokenResp.auth_token,
      });
    } catch (err) {
      const parsed = extractApiError(err);
      res.status(parsed.status).json({ error: parsed.message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Wayfinder server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Wayfinder server:', err);
  process.exit(1);
});
