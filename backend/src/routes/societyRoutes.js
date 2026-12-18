import { Router } from "express";
import authenticate from "../middlewares/authMiddleware.js";
import requireTenant from "../middlewares/tenantMiddleware.js";
import validateRequest from "../middlewares/validateRequest.js";
import * as ctrl from "../controllers/societyController.js";

const router = Router();

// All society routes require authentication
router.use(authenticate);

// 1. Platform-level / Multi-Tenant listing
router.get("/", ctrl.listSocieties);
router.post("/", validateRequest(ctrl.createSocietySchema), ctrl.createSociety);

// 2. Specific Society Routes (scoped via tenant check)
router.use("/:societyId", requireTenant);

router.get("/:societyId", ctrl.getSociety);
router.put("/:societyId", ctrl.updateSociety);
router.get("/:societyId/topology", ctrl.getTopology);

// Wings Management
router.get("/:societyId/wings", ctrl.listWings);
router.post("/:societyId/wings", validateRequest(ctrl.createWingSchema), ctrl.createWing);
router.put("/:societyId/wings/:wingId", ctrl.updateWing);
router.delete("/:societyId/wings/:wingId", ctrl.deleteWing);

// Flats Management (Bulk Auto-Generate & Single Entity Alteration)
router.get("/:societyId/flats", ctrl.listFlats);
router.post("/:societyId/flats", validateRequest(ctrl.singleFlatSchema), ctrl.createFlat);
router.post("/:societyId/flats/auto-generate", validateRequest(ctrl.autoGenerateFlatsSchema), ctrl.autoGenerateFlats);
router.put("/:societyId/flats/:flatId", ctrl.updateFlat);
router.delete("/:societyId/flats/:flatId", ctrl.deleteFlat);

export default router;
