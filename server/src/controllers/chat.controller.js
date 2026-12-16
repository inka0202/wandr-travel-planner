import { asyncHandler } from '../utils/asyncHandler.js';
import * as chatService from '../services/chatService.js';
import { messageViews } from '../services/chatView.js';

export const getMessages = asyncHandler(async (req, res) => {
  const { trip } = req.tripCtx;
  const { before, after } = req.query;
  const { messages, hasMore } = await chatService.history({ tripId: trip._id, before, after });
  res.json({ messages: await messageViews(messages, trip), hasMore });
});
