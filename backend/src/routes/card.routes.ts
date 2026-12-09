import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import {
  getCardConfig, updateCardConfig,
  getMyDeal, getAllDeals, triggerDeal,
  redealUser, redealAll, resetDeal, unlockCard,
  recalculateCardEffects, getPressConferenceReveals, getCardStats,
} from '../controllers/card.controller';
import {
  playCard, getActiveCardPlays, getMySpyResults, revealMimic,
} from '../controllers/cardPlay.controller';

const router = Router({ mergeParams: true });

router.use(requireAuth);

// Config
router.get('/config',  getCardConfig);
router.put('/config',  updateCardConfig);

// Deals
router.get('/deal',    getMyDeal);
router.get('/deals',   getAllDeals);
router.post('/deal',   triggerDeal);

// Redeal / reset
router.post('/redeal',       redealUser);
router.post('/redeal-all',   redealAll);
router.post('/reset',        resetDeal);
router.post('/recalculate',  recalculateCardEffects);

// Unlock
router.post('/unlock',         unlockCard);

// Mimo: elegir a ciegas a quién copiar
router.post('/mimic',          revealMimic);

// Play
router.post('/play',           playCard);
router.get('/active',          getActiveCardPlays);
router.get('/press-reveals',   getPressConferenceReveals);
router.get('/spy-results',     getMySpyResults);
router.get('/stats',           getCardStats);

export default router;
