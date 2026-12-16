import { asyncHandler } from '../utils/asyncHandler.js';
import * as aiService from '../services/aiService.js';
import { ask } from '../services/aiAssistant.js';

export const getAiMessages = asyncHandler(async (req, res) => {
  const { before, after } = req.query;
  const [page, state] = await Promise.all([
    aiService.history({ trip: req.tripCtx.trip, before, after }),
    aiService.panelState(req.tripCtx),
  ]);
  res.json({ ...page, state });
});

export const sendAiMessage = asyncHandler(async (req, res) => {
  const { text, clientId, forecast = null } = req.body;
  const { messages, created } = await ask({ ctx: req.tripCtx, text, clientId, forecast });
  res
    .status(created ? 201 : 200)
    .json({ messages, state: await aiService.panelState(req.tripCtx) });
});
