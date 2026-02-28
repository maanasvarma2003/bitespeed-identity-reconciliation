import express, { Application, Request, Response, NextFunction } from 'express';
import { initDatabase } from './database';
import identifyRouter from './routes/identify';

const app: Application = express();
const PORT = process.env.PORT || 3000;

// ── Middleware ─────────────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Request logger
app.use((req: Request, _res: Response, next: NextFunction) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
    next();
});

// ── Routes ─────────────────────────────────────────────────────────────────────
app.use('/', identifyRouter);

// Health check
app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

// 404 handler
app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'Route not found.' });
});

// Global error handler
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[Unhandled Error]', err);
    res.status(500).json({ error: 'Internal server error.' });
});

// ── Bootstrap ──────────────────────────────────────────────────────────────────
async function bootstrap(): Promise<void> {
    try {
        // sql.js requires async initialization (WASM loading)
        await initDatabase();

        app.listen(PORT, () => {
            console.log(`\n✅  Bitespeed Identity Reconciliation Service`);
            console.log(`   Running on http://localhost:${PORT}`);
            console.log(`   POST http://localhost:${PORT}/identify`);
            console.log(`   GET  http://localhost:${PORT}/health\n`);
        });
    } catch (err) {
        console.error('❌ Failed to start server:', err);
        process.exit(1);
    }
}

bootstrap();

export default app;
