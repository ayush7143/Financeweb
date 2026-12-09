import { Request, Response, NextFunction } from 'express';
import { ZodSchema, ZodError } from 'zod';
import { BadRequestError } from '../utils/errors';
import { logger } from '../config/logger';

interface ValidationSchemas {
  body?: ZodSchema;
  query?: ZodSchema;
  params?: ZodSchema;
}

export function validate(schemas: ValidationSchemas) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (schemas.params) {
        req.params = schemas.params.parse(req.params);
      }
      if (schemas.query) {
        req.query = schemas.query.parse(req.query);
      }
      if (schemas.body) {
        req.body = schemas.body.parse(req.body);
      }
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        const { fieldErrors, formErrors } = err.flatten();
        const detailsSummary = Object.entries(fieldErrors)
          .flatMap(([field, messages]) =>
            Array.isArray(messages) ? messages.map((msg) => `${field}: ${msg}`) : []
          )
          .concat(formErrors);

        logger.warn('Request validation failed', {
          method: req.method,
          path: req.originalUrl,
          fields: Object.keys(fieldErrors),
        });

        const message =
          detailsSummary.length > 0
            ? `Validation failed: ${detailsSummary.join('; ')}`
            : 'Validation failed';

        return next(new BadRequestError(message, fieldErrors));
      }
      next(err);
    }
  };
}
