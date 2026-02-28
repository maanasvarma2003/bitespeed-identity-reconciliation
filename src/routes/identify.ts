import { Router, Request, Response } from 'express';
import { identify } from '../contactService';
import { IdentifyRequest, IdentifyResponse } from '../types';

const router = Router();

/**
 * POST /identify
 * Body: { email?: string, phoneNumber?: string | number }
 */
router.post('/identify', (req: Request, res: Response): void => {
    try {
        const body = req.body as IdentifyRequest;

        // Validate: at least one of email or phoneNumber must be present
        const email = body.email !== undefined ? body.email : null;
        const phoneNumber =
            body.phoneNumber !== undefined && body.phoneNumber !== null
                ? String(body.phoneNumber)
                : null;

        if (!email && !phoneNumber) {
            res.status(400).json({
                error: 'At least one of "email" or "phoneNumber" must be provided.',
            });
            return;
        }

        // Basic email format validation (if provided)
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            res.status(400).json({ error: 'Invalid email format.' });
            return;
        }

        const consolidated = identify({ email, phoneNumber });

        const response: IdentifyResponse = {
            contact: consolidated,
        };

        res.status(200).json(response);
    } catch (err: unknown) {
        console.error('[/identify] Error:', err);
        res.status(500).json({
            error: 'Internal server error. Please try again later.',
        });
    }
});

export default router;
