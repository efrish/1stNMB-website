import { Router, type IRouter } from "express";
import healthRouter from "./health";
import applicationsRouter from "./applications";
import adminRouter from "./admin";
import contactInquiriesRouter from "./contact-inquiries";
import contactAdminRouter from "./contact-admin";

const router: IRouter = Router();

router.use(healthRouter);
router.use(applicationsRouter);
router.use(adminRouter);

// Contact inquiries are intentionally development-only. Keeping both the
// public endpoint and its admin projection behind this mount prevents
// production requests from querying the contact table.
if (process.env.NODE_ENV !== "production") {
  router.use(contactInquiriesRouter);
  router.use(contactAdminRouter);
}

export default router;
