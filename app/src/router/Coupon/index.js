const createRouter = require("express").Router;
const AdminRouter = createRouter();
const { admin: adminHandler } = require("../../handler/Coupon");
const { translateErrors } = require("../apiError");

AdminRouter.get("/coupons", adminHandler.list);
AdminRouter.get("/coupons/:id", adminHandler.detail);
AdminRouter.post("/coupons", adminHandler.store);
AdminRouter.put("/coupons/:id", adminHandler.update);
AdminRouter.delete("/coupons/:id", adminHandler.destroy);

AdminRouter.use(translateErrors(adminHandler.toApiError));

exports.admin = AdminRouter;
