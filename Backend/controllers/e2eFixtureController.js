import { randomBytes } from "node:crypto";
import Alerts from "../models/Alerts.js";
import Reports from "../models/Reports.js";
import User from "../models/User.js";
import { deleteCache } from "../services/redis/cacheServices.js";
import AppError from "../utils/AppError.js";
import { invalidateKey } from "../utils/CacheService.js";

const isAuthorizedE2ERequest = (req) => {
    const bypassSecret = process.env.E2E_BYPASS_SECRET || "e2e-test-bypass";
    return process.env.NODE_ENV === "test"
        && req.headers["x-e2e-bypass-secret"] === bypassSecret;
};

const invalidateFixtureCaches = async (userIds = []) => {
    const keys = ["reports:admin", "alerts:all", ...userIds.map((id) => `reports:user:${id}`)];
    await Promise.all(keys.map(async (key) => {
        await deleteCache(key);
        await invalidateKey(key);
    }));
};

export const seedReportAdminFixtures = async (req, res, next) => {
    if (!isAuthorizedE2ERequest(req)) {
        return next(new AppError(403, "E2E authorization required"));
    }

    const { admin, ownerEmail, emptyUser, runId } = req.body;
    if (!admin?.email || !admin?.password || !ownerEmail || !emptyUser?.email || !emptyUser?.password || !runId) {
        return next(new AppError(400, "Admin credentials, report owner email, empty user credentials, and run ID are required"));
    }

    try {
        let adminUser = await User.findOne({ email: admin.email });
        if (!adminUser) {
            adminUser = await User.create({
                firstName: admin.firstName || "Test",
                lastName: admin.lastName || "Admin",
                email: admin.email,
                password: admin.password,
                role: "admin",
            });

        } else if (adminUser.role !== "admin") {
            adminUser.role = "admin";
            await adminUser.save();

        }

        let owner = await User.findOne({ email: ownerEmail });
        if (!owner) {
            owner = await User.create({
                firstName: "Test",
                lastName: "Owner",
                email: ownerEmail,
                password: randomBytes(32).toString("hex"),
                role: "user",
            });
        }

        let noReportsUser = await User.findOne({ email: emptyUser.email });
        if (!noReportsUser) {
            noReportsUser = await User.create({
                firstName: emptyUser.firstName || "Empty",
                lastName: emptyUser.lastName || "Reporter",
                email: emptyUser.email,
                password: emptyUser.password,
                role: "user",
            });
        }

        const previousReports = await Reports.find({ "aiAnalysis.e2eFixtureId": runId, }).select("_id");
        const previousReportIds = previousReports.map(({ _id }) => _id);
        if (previousReportIds.length) {
            await Alerts.deleteMany({ reportId: { $in: previousReportIds } });
            await Reports.deleteMany({ _id: { $in: previousReportIds } });
        }

        const disasterTypes = [
            "flood", "earthquake", "landslide", "wildfire",
            "flood", "earthquake", "landslide", "wildfire",
            "flood", "earthquake", "landslide", "wildfire",
        ];
        const severities = [
            "critical", "critical", "critical", "critical",
            "high", "high", "high", "high",
            "medium", "medium", "medium", "medium",
        ];
        // Cycle through every persisted status so alert cards cover all status badges.
        const alertStatuses = ["Active", "Resolved", "false_alarm"];
        const locations = disasterTypes.map((_, index) => ({
            type: "Point",
            coordinates: [73.8 + index * 0.01, 18.4 + index * 0.01],
            address: index % 4 === 0 ? "Mumbai, India" : "Pune, India",
        }));

        const reports = await Reports.create(locations.map((location, index) => ({
            disasterType: disasterTypes[index],
            description: `[E2E ${runId}] ${disasterTypes[index]} report submitted by another user. Fixture report ${index + 1}.`,
            location,
            status: index % 2 === 0 ? "verified" : "rejected",
            submittedBy: owner._id,
            aiAnalysis: { e2eFixtureId: runId },
        })));

        const alerts = await Alerts.create(reports.map((report, index) => ({
            title: `${disasterTypes[index][0].toUpperCase()}${disasterTypes[index].slice(1)} warning${Math.floor(index / 4) ? `-${Math.floor(index / 4)}` : ""} [E2E ${runId}]`,
            disasterType: disasterTypes[index],
            description: report.description,
            severity: severities[index],
            confidence: index % 4 === 0 ? 0.9 : 0.8,
            location: report.location,
            status: alertStatuses[index % alertStatuses.length],
            reportId: report._id,
            alertBy: adminUser._id,
            source: "report",
            sourceCount: index % 4 === 0 ? 2 : 1,
        })));

        await Promise.all(reports.map((report, index) => {
            report.alertId = alerts[index]._id;
            return report.save();
        }));

        await invalidateFixtureCaches([adminUser._id, owner._id, noReportsUser._id]);

        return res.status(201).json({
            status: "success",
            admin: { email: adminUser.email, role: adminUser.role },
            emptyUser: { email: noReportsUser.email, role: noReportsUser.role },
            reports: reports.map(({ _id, description, status }) => ({ id: _id, description, status })),
            alerts: alerts.map(({ _id, title }) => ({ id: _id, title })),
        });

    } catch (error) {
        return next(error);

    }
};

export const cleanupReportAdminFixtures = async (req, res, next) => {
    if (!isAuthorizedE2ERequest(req)) {
        return next(new AppError(403, "E2E authorization required"));
    }

    const { adminEmail, ownerEmail, emptyUserEmail, runId } = req.body;
    if (!adminEmail || !ownerEmail || !emptyUserEmail || !runId) {
        return next(new AppError(400, "Admin, report owner, and empty user emails and run ID are required"));
    }

    try {
        const fixtureReports = await Reports.find({ "aiAnalysis.e2eFixtureId": runId }).select("_id");
        const reportIds = fixtureReports.map(({ _id }) => _id);
        if (reportIds.length) {
            await Alerts.deleteMany({ reportId: { $in: reportIds } });
            await Reports.deleteMany({ _id: { $in: reportIds } });
        }

        const fixtureEmails = [adminEmail, ownerEmail, emptyUserEmail];
        const users = await User.find({ email: { $in: fixtureEmails } }).select("_id");
        await User.deleteMany({ email: { $in: fixtureEmails } });

        await invalidateFixtureCaches(users.map(({ _id }) => _id));

        return res.status(200).json({ status: "success" });

    } catch (error) {
        return next(error);

    }
};
