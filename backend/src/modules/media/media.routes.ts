import { Router, Request, Response } from 'express';
import { MediaAsset } from '../../models';
import { asyncHandler } from '../../middleware/auth';
import { NotFoundError } from '../../utils/errors';

const router = Router();
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

router.get(
  '/:publicId',
  asyncHandler(async (req: Request, res: Response) => {
    const publicId = String(req.params.publicId || '').trim();
    if (!UUID_RE.test(publicId)) {
      throw new NotFoundError('Media asset not found');
    }

    const asset = await MediaAsset.findOne({ publicId }).select('+data mimeType sizeBytes sha256');
    if (!asset || !asset.data) {
      throw new NotFoundError('Media asset not found');
    }

    res.setHeader('Content-Type', asset.mimeType);
    res.setHeader('Content-Length', String(asset.sizeBytes));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    // Required so the Vercel frontend can render images served by the Render backend
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('ETag', `"${asset.sha256}"`);
    res.send(asset.data);
  })
);

export default router;
