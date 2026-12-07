import express from "express"
import { register, login, logout, deleteUser, refreshToken, UpdateUser, getCurrentUser } from "../controllers/authController.js";
import { cleanupReportAdminFixtures, seedReportAdminFixtures } from "../controllers/e2eFixtureController.js";
import { loginLimiter, protect } from "../middleware/authMiddleware.js";

const router = express.Router();

//POST Routes
router.post("/register", register);
router.post("/login", loginLimiter, login);
router.post("/refresh", refreshToken)
router.post("/logout", protect, logout);
router.post("/user/delete", protect, deleteUser);
router.post('/user/update', protect, UpdateUser);

if (process.env.NODE_ENV === "test") {
    router.post("/test/seed-report-admin", seedReportAdminFixtures);
    router.post("/test/cleanup-report-admin", cleanupReportAdminFixtures);
}

//GET Routes
router.get("/me", protect, getCurrentUser)

export default router;
