import express from 'express';

/** Parse JSON and form bodies, with a size limit to block oversized payloads. */
export const jsonParser = express.json({ limit: '1mb' });
export const urlencodedParser = express.urlencoded({ extended: true, limit: '1mb' });
