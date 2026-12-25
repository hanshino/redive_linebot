import { Router } from "express";
import { admin } from "../../handler/Coupon";
import { translateErrors } from "../../middleware/apiError";

const AdminRouter = Router();

AdminRouter.get("/coupons", admin.list);
AdminRouter.get("/coupons/:id", admin.detail);
AdminRouter.post("/coupons", admin.store);
AdminRouter.put("/coupons/:id", admin.update);
AdminRouter.delete("/coupons/:id", admin.destroy);

AdminRouter.use(translateErrors(admin.toApiError));

export { AdminRouter as admin };
