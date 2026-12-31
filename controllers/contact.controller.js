import { getDb } from '../config/db.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { contactSchema } from '../validators/contact.validator.js';

export const contactMessage = asyncHandler(async (req, res) => {
  const result = contactSchema.safeParse(req.body || {});
  if (!result.success) {
    return res.status(422).json({
      success: false,
      message: 'Validation failed',
      errors: result.error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message })),
    });
  }
  const db = await getDb();
  await db.collection('contactMessages').insertOne({ ...result.data, createdAt: new Date() });
  res.status(201).json({ success: true, message: 'Message sent successfully' });
});

export default contactMessage;
