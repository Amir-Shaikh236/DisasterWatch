/* eslint-disable */
import { expect, test } from "@playwright/test";

const backendBaseURL = (process.env.VITE_API_URL || "http://localhost:5000").replace(/\/$/, "");

let adminUser;
let emptyUser;
let ownerEmail;
let fixtureRunId;

const fixtureTag = () => `[E2E ${fixtureRunId}]`;

const fixtureAlertTitle = (disasterType, severityGroup = 0) => {
    const type = disasterType[0].toUpperCase() + disasterType.slice(1);
    const groupSuffix = severityGroup ? `-${severityGroup}` : "";
    return `${type} warning${groupSuffix} ${fixtureTag()}`;
};

const fixtureReportDescription = (disasterType, reportNumber) => `${fixtureTag()} ${disasterType} report submitted by another user. Fixture report ${reportNumber}.`;

const fixtureAlertCards = (page) => page.getByRole("article").filter({ hasText: fixtureTag() });

const alertCard = (page, disasterType, severityGroup = 0) =>
    page.getByRole("article", {
        name: fixtureAlertTitle(disasterType, severityGroup),
        exact: true,
    });

const alertCardForTitle = (page, title) => page.getByRole("article", { name: title, exact: true });

const applyAlertFilters = async (page, disasterTypes = [], severity = "all") => {
    await page.getByRole("button", { name: /^Filter(?: \d+)?$/i }).click();
    const dialog = page.getByRole("dialog");

    // Reset first so each matrix case is independent of the previous filter selection.
    await dialog.getByRole("button", { name: /^Reset$/i }).click();
    for (const disasterType of disasterTypes) {
        await dialog.getByRole("checkbox", { name: new RegExp(`^${disasterType}$`, "i") }).click();
    }

    if (severity !== "all") {
        await dialog.getByRole("combobox", { name: /severity/i }).click();
        await page.getByRole("option", { name: new RegExp(`^${severity}$`, "i") }).click();
    }

    await dialog.getByRole("button", { name: /Apply Filters/i }).click();
};

const login = async (page, user) => {
    const loginResponsePromise = page.waitForResponse(response =>
        response.url().includes("/api/auth/login")
    );

    await page.goto("/");
    await page.getByLabel(/email/i).fill(user.email);
    await page.getByLabel("Password", { exact: true }).fill(user.password);
    await page.getByRole("button", { name: "Login", exact: true }).click();

    const loginResponse = await loginResponsePromise;
    if (loginResponse.status() !== 200) {
        throw new Error(`E2E login failed: ${loginResponse.status()} ${await loginResponse.text()}`);
    }

    await expect(page).toHaveURL(/\/dashboard$/);
};

test.describe.serial("Alert Access and Functionality", () => {

    test.beforeAll(async ({ request }) => {
        const runSuffix = `${test.info().project.name}.${test.info().workerIndex}.${Date.now()}`;
        adminUser = {
            email: `e2e.alert.admin.${runSuffix}@disasterwatch.io`,
            password: "SecurePassword123!",
            firstName: "Alert",
            lastName: "Admin",
        };
        emptyUser = {
            email: `e2e.alert.user.${runSuffix}@disasterwatch.io`,
            password: "SecurePassword123!",
            firstName: "Alert",
            lastName: "User",
        };
        ownerEmail = `e2e.alert.owner.${runSuffix}@disasterwatch.io`;
        fixtureRunId = `${test.info().project.name}-${test.info().workerIndex}-${Date.now()}`;

        const seedResponse = await request.post(`${backendBaseURL}/api/auth/test/seed-report-admin`, {
            data: {
                admin: adminUser,
                ownerEmail,
                emptyUser,
                runId: fixtureRunId,
            },
            headers: { "x-e2e-bypass-secret": process.env.E2E_BYPASS_SECRET || "e2e-test-bypass" },
            failOnStatusCode: false,
        });

        if (seedResponse.status() !== 201) {
            throw new Error(`Failed to seed alert fixtures: ${seedResponse.status()} ${await seedResponse.text()}`);
        }

        const seededFixtures = await seedResponse.json();
        if (seededFixtures.admin?.role !== "admin"
            || seededFixtures.emptyUser?.role !== "user"
            || seededFixtures.alerts?.length !== 12
            || seededFixtures.reports?.length !== 12) {
            throw new Error("E2E alert fixture setup returned incomplete data");
        }
    });

    test.afterAll(async ({ request }) => {
        const cleanupResponse = await request.post(`${backendBaseURL}/api/auth/test/cleanup-report-admin`, {
            data: {
                adminEmail: adminUser.email,
                ownerEmail,
                emptyUserEmail: emptyUser.email,
                runId: fixtureRunId,
            },
            headers: { "x-e2e-bypass-secret": process.env.E2E_BYPASS_SECRET || "e2e-test-bypass" },
            failOnStatusCode: false,
        });

        if (cleanupResponse.status() !== 200) {
            throw new Error(`Failed to clean up alert fixtures: ${cleanupResponse.status()} ${await cleanupResponse.text()}`);
        }
    });

    test.beforeEach(async ({ page }) => {
        await page.context().clearCookies();
        await login(page, adminUser);
        await page.goto("/alerts");
    });

    test("renders the seeded alerts and severity summaries", async ({ page }) => {
        await expect(page.getByRole("heading", { name: /^Alerts$/i })).toBeVisible();
        await expect(page.getByRole("heading", { name: /Recent Disaster Alerts/i })).toBeVisible();

        const fixtureCards = fixtureAlertCards(page);
        await expect(fixtureCards).toHaveCount(12);
        await expect(fixtureCards.filter({ hasText: /Critical Priority/i })).toHaveCount(4);
        await expect(fixtureCards.filter({ hasText: /High Priority/i })).toHaveCount(4);
        await expect(fixtureCards.filter({ hasText: /Medium Priority/i })).toHaveCount(4);

        const allAlertCards = page.getByRole("article");
        const activeAlertCount = await allAlertCards.filter({ hasText: /\bActive\b/ }).count();
        await expect(page.getByText(`${activeAlertCount} Active`, { exact: true })).toBeVisible();
    });

    test("renders alert details and the supported status badges", async ({ page }) => {
        const floodCard = alertCard(page, "flood");
        await expect(floodCard.getByText("Active", { exact: true })).toBeVisible();
        await expect(floodCard.getByText("90.00%", { exact: true })).toBeVisible();
        await expect(floodCard.getByText("Reports: 2", { exact: true })).toBeVisible();
        await expect(floodCard.getByText("Mumbai, India", { exact: true })).toBeVisible();
        await expect(floodCard.getByRole("progressbar", { name: "Confidence 90.00%" }))
            .toHaveAttribute("aria-valuenow", "90");

        const resolvedCard = alertCard(page, "earthquake");
        await expect(resolvedCard.getByText("Resolved", { exact: true })).toBeVisible();
        await expect(resolvedCard.getByText("Reports: 1", { exact: true })).toBeVisible();

        const falseAlarmCard = alertCard(page, "landslide");
        await expect(falseAlarmCard.getByText("False Alarm", { exact: true })).toBeVisible();
    });

    test("each disaster-type filter returns only its matching fixture alerts", async ({ page }) => {
        for (const disasterType of ["earthquake", "flood", "landslide", "wildfire"]) {
            await applyAlertFilters(page, [disasterType]);

            const matchingCards = fixtureAlertCards(page);
            await expect(matchingCards).toHaveCount(3);
            await expect(matchingCards.getByText(disasterType, { exact: true })).toHaveCount(3);
        }
    });

    test("each severity filter returns only its matching fixture alerts", async ({ page }) => {
        for (const [severity, expectedLabel] of [
            ["critical", "Critical Priority"],
            ["high", "High Priority"],
            ["medium", "Medium Priority"],
        ]) {
            await applyAlertFilters(page, [], severity);

            const matchingCards = fixtureAlertCards(page);
            await expect(matchingCards).toHaveCount(4);
            await expect(matchingCards.filter({ hasText: expectedLabel })).toHaveCount(4);
        }
    });

    test("every disaster-type and severity combination returns its matching fixture alert", async ({ page }) => {
        test.setTimeout(120_000);

        // Fixtures repeat the four disaster types once per severity group, so each pair matches one alert.
        const severityGroups = [
            ["critical", 0],
            ["high", 1],
            ["medium", 2],
        ];

        for (const disasterType of ["earthquake", "flood", "landslide", "wildfire"]) {
            for (const [severity, group] of severityGroups) {
                await applyAlertFilters(page, [disasterType], severity);

                const matchingCards = fixtureAlertCards(page);
                await expect(matchingCards).toHaveCount(1);
                await expect(page.getByRole("heading", {
                    name: fixtureAlertTitle(disasterType, group),
                    exact: true,
                })).toBeVisible();
            }
        }
    });

    test("multiple disaster types can be combined with a severity", async ({ page }) => {
        await applyAlertFilters(page, ["flood", "earthquake"], "high");

        const matchingCards = fixtureAlertCards(page);
        await expect(matchingCards).toHaveCount(2);
        await expect(matchingCards.filter({ hasText: /High Priority/i })).toHaveCount(2);
        await expect(page.getByRole("heading", {
            name: fixtureAlertTitle("flood", 1),
            exact: true,
        })).toBeVisible();
        await expect(page.getByRole("heading", {
            name: fixtureAlertTitle("earthquake", 1),
            exact: true,
        })).toBeVisible();
    });

    test("filter count and results remain unchanged when an unapplied selection is dismissed", async ({ page }) => {
        await applyAlertFilters(page, ["flood"]);
        await expect(page.getByRole("button", { name: /Filter 1/i })).toBeVisible();
        await expect(fixtureAlertCards(page)).toHaveCount(3);

        await page.getByRole("button", { name: /Filter 1/i }).click();
        const dialog = page.getByRole("dialog");
        await dialog.getByRole("checkbox", { name: /^earthquake$/i }).click();
        await page.keyboard.press("Escape");

        await expect(dialog).not.toBeVisible();
        await expect(page.getByRole("button", { name: /Filter 1/i })).toBeVisible();
        await expect(fixtureAlertCards(page)).toHaveCount(3);
    });

    test("Reset clears selections even before filters are applied", async ({ page }) => {
        await page.getByRole("button", { name: /^Filter$/i }).click();
        const dialog = page.getByRole("dialog");
        await dialog.getByRole("checkbox", { name: /^wildfire$/i }).click();
        await dialog.getByRole("combobox", { name: /severity/i }).click();
        await page.getByRole("option", { name: /^medium$/i }).click();

        await dialog.getByRole("button", { name: /^Reset$/i }).click();
        await expect(dialog.getByRole("checkbox", { name: /^wildfire$/i })).not.toBeChecked();
        await expect(dialog.getByRole("combobox", { name: /severity/i })).toHaveText(/all/i);
        await dialog.getByRole("button", { name: /Apply Filters/i }).click();

        await expect(page.getByRole("button", { name: /^Filter$/i })).toBeVisible();
        await expect(fixtureAlertCards(page)).toHaveCount(12);
    });

    test("Total Alerts clears filters selected in the filter dialog", async ({ page }) => {
        await applyAlertFilters(page, ["flood"], "critical");
        await expect(fixtureAlertCards(page)).toHaveCount(1);

        await page.getByText("Total Alerts", { exact: true }).click();
        const filterButton = page.getByRole("button", { name: /^Filter(?: \d+)?$/i });
        await filterButton.click();

        const dialog = page.getByRole("dialog");
        await expect(dialog.getByRole("checkbox", { name: /^flood$/i })).not.toBeChecked();
        await expect(dialog.getByRole("combobox", { name: /severity/i })).toHaveText(/all/i);
        await dialog.getByRole("button", { name: /Apply Filters/i }).click();

        await expect(page.getByRole("button", { name: /^Filter$/i })).toBeVisible();
        await expect(fixtureAlertCards(page)).toHaveCount(12);
    });

    test("an empty alert response leaves the page usable with a zero confidence average", async ({ browser }) => {
        // Intercept before login because the app fetches alerts as soon as authentication succeeds.
        const emptyPage = await browser.newPage();
        await emptyPage.route("**/api/alerts/getAlerts", route =>
            route.fulfill({ status: 200, contentType: "application/json", body: "[]" })
        );

        try {
            await login(emptyPage, adminUser);
            await emptyPage.getByRole("link", { name: "ALERTS" }).click();

            await expect(emptyPage.getByRole("heading", { name: /^Alerts$/i })).toBeVisible();
            await expect(emptyPage.getByRole("heading", { name: /Recent Disaster Alerts/i })).toBeVisible();
            await expect(emptyPage.getByRole("button", { name: /^Delete / })).toHaveCount(0);

            const confidenceSummary = emptyPage.getByRole("group", { name: "Average Confidence" });
            await expect(confidenceSummary.getByText("0.0%", { exact: true })).toBeVisible();
        } finally {
            await emptyPage.close();
        }
    });

    test("an alert API failure does not crash the page", async ({ browser }) => {
        const errorPage = await browser.newPage();
        await errorPage.route("**/api/alerts/getAlerts", route =>
            route.fulfill({
                status: 503,
                contentType: "application/json",
                body: JSON.stringify({ message: "Alert service unavailable" }),
            })
        );

        try {
            await login(errorPage, adminUser);
            await errorPage.getByRole("link", { name: "ALERTS" }).click();

            await expect(errorPage.getByRole("heading", { name: /^Alerts$/i })).toBeVisible();
            await expect(errorPage.getByRole("heading", { name: /Recent Disaster Alerts/i })).toBeVisible();
            await expect(errorPage.getByRole("button", { name: /^Delete / })).toHaveCount(0);
        } finally {
            await errorPage.close();
        }
    });

    test("filters by disaster type and severity, then resets the filters", async ({ page }) => {
        const fixtureCards = fixtureAlertCards(page);
        await expect(fixtureCards).toHaveCount(12);

        await page.getByRole("button", { name: /^Filter$/i }).click();
        const filterDialog = page.getByRole("dialog");
        await filterDialog.getByRole("checkbox", { name: /flood/i }).click();
        await filterDialog.getByRole("combobox", { name: /severity/i }).click();
        await page.getByRole("option", { name: /^critical$/i }).click();
        await filterDialog.getByRole("button", { name: /Apply Filters/i }).click();

        await expect(page.getByRole("button", { name: /Filter 2/i })).toBeVisible();
        await expect(fixtureCards).toHaveCount(1);
        await expect(page.getByRole("heading", { name: fixtureAlertTitle("flood"), exact: true })).toBeVisible();

        await page.getByRole("button", { name: /Filter 2/i }).click();
        const resetDialog = page.getByRole("dialog");
        await resetDialog.getByRole("button", { name: /^Reset$/i }).click();
        await resetDialog.getByRole("button", { name: /Apply Filters/i }).click();

        await expect(page.getByRole("button", { name: /^Filter$/i })).toBeVisible();
        await expect(fixtureCards).toHaveCount(12);
    });

    test("summary cards filter the alert list by severity", async ({ page }) => {
        const fixtureCards = fixtureAlertCards(page);
        await expect(fixtureCards).toHaveCount(12);

        await page.getByText("Critical Alerts", { exact: true }).click();
        await expect(fixtureCards).toHaveCount(4);
        await expect(fixtureCards.filter({ hasText: /Critical Priority/i })).toHaveCount(4);
        await expect(fixtureCards.filter({ hasText: /High Priority|Medium Priority/i })).toHaveCount(0);

        await page.getByText("High Priority Alerts", { exact: true }).click();
        await expect(fixtureCards).toHaveCount(4);
        await expect(fixtureCards.filter({ hasText: /High Priority/i })).toHaveCount(4);
        await expect(fixtureCards.filter({ hasText: /Critical Priority|Medium Priority/i })).toHaveCount(0);
    });

    test("average confidence reflects the alerts currently shown", async ({ page }) => {
        const getVisibleAlertConfidence = async () => {
            const alertCards = page.getByRole("article");
            const count = await alertCards.count();
            const values = [];

            for (let index = 0; index < count; index++) {
                const value = await alertCards.nth(index).getByRole("progressbar").getAttribute("aria-valuenow");
                values.push(Number(value));
            }

            return values;
        };

        const assertAverageConfidence = async (fixtureCount) => {
            // Wait for the async alert fetch (or filter update) before reading card values.
            await expect(fixtureAlertCards(page)).toHaveCount(fixtureCount);
            const values = await getVisibleAlertConfidence();
            expect(values.length).toBeGreaterThan(0);
            const expected = `${(values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1)}%`;
            const summary = page.getByRole("group", { name: "Average Confidence" });
            await expect(summary.getByText(expected, { exact: true })).toBeVisible();
        };

        await assertAverageConfidence(12);
        await page.getByText("Critical Alerts", { exact: true }).click();
        await assertAverageConfidence(4);
    });

    test("regular users can view alerts but cannot delete them", async ({ browser }) => {
        const userPage = await browser.newPage();

        try {
            await login(userPage, emptyUser);
            await userPage.goto("/alerts");

            await expect(userPage.getByRole("heading", { name: /^Alerts$/i })).toBeVisible();
            await expect(userPage.getByRole("article").filter({ hasText: fixtureTag() })).toHaveCount(12);
            await expect(userPage.getByRole("button", { name: /^Delete / })).toHaveCount(0);
        } finally {
            await userPage.close();
        }
    });

    test("admin can confirm deleting an alert", async ({ page }) => {
        const title = fixtureAlertTitle("flood");
        const alertCard = alertCardForTitle(page, title);
        await expect(alertCard).toBeVisible();
        await alertCard.getByRole("button", { name: `Delete ${title}` }).click();

        const confirmation = page.getByRole("alertdialog");
        await expect(confirmation).toBeVisible();
        await expect(confirmation.getByText(/This action cannot be undone\./))
            .toBeVisible();

        const deleteResponsePromise = page.waitForResponse(response =>
            response.request().method() === "DELETE"
            && response.url().includes("/api/alerts/delete/")
        );
        await confirmation.getByRole("button", { name: /^Delete$/i }).click();

        expect((await deleteResponsePromise).status()).toBe(200);
        await expect(page.getByText(/Alert Deleted Successfully/i)).toBeVisible();
        await expect(alertCard).toHaveCount(0);
    });

    test("a failed alert deletion keeps the alert and confirmation available", async ({ page }) => {
        const title = fixtureAlertTitle("flood", 2);
        const alertCard = alertCardForTitle(page, title);
        await expect(alertCard).toBeVisible();
        await alertCard.getByRole("button", { name: `Delete ${title}` }).click();

        await page.route("**/api/alerts/delete/**", route =>
            route.fulfill({
                status: 500,
                contentType: "application/json",
                body: JSON.stringify({ message: "Delete failed" }),
            })
        );

        const confirmation = page.getByRole("alertdialog");
        const deleteResponsePromise = page.waitForResponse(response =>
            response.request().method() === "DELETE"
            && response.url().includes("/api/alerts/delete/")
        );
        await confirmation.getByRole("button", { name: /^Delete$/i }).click();

        expect((await deleteResponsePromise).status()).toBe(500);
        await expect(confirmation).toBeVisible();
        await expect(confirmation.getByRole("button", { name: /^Delete$/i })).toBeEnabled();

        // The confirmation dialog is modal, so close it before asserting the card underneath.
        await confirmation.getByRole("button", { name: /^Cancel$/i }).click();
        await expect(confirmation).not.toBeVisible();
        await expect(alertCard).toBeVisible();
    });

    test("canceling alert deletion sends no request and leaves the alert visible", async ({ page }) => {
        let deleteRequests = 0;
        page.on("request", request => {
            if (request.method() === "DELETE" && request.url().includes("/api/alerts/delete/")) {
                deleteRequests++;
            }
        });

        const title = fixtureAlertTitle("flood", 1);
        const alertCard = alertCardForTitle(page, title);
        await expect(alertCard).toBeVisible();
        await alertCard.getByRole("button", { name: `Delete ${title}` }).click();

        const confirmation = page.getByRole("alertdialog");
        await expect(confirmation).toBeVisible();
        await confirmation.getByRole("button", { name: /^Cancel$/i }).click();

        await expect(confirmation).not.toBeVisible();
        await expect(alertCard).toBeVisible();
        expect(deleteRequests).toBe(0);
    });

    test("repeated confirmation clicks send one alert deletion request", async ({ page }) => {
        let deleteRequests = 0;
        page.on("request", request => {
            if (request.method() === "DELETE" && request.url().includes("/api/alerts/delete/")) {
                deleteRequests++;
            }
        });

        const title = fixtureAlertTitle("earthquake", 1);
        const alertCard = alertCardForTitle(page, title);
        await expect(alertCard).toBeVisible();
        await alertCard.getByRole("button", { name: `Delete ${title}` }).click();

        const confirmation = page.getByRole("alertdialog");
        const deleteResponsePromise = page.waitForResponse(response =>
            response.request().method() === "DELETE"
            && response.url().includes("/api/alerts/delete/")
        );
        await confirmation.getByRole("button", { name: /^Delete$/i }).dblclick();

        expect((await deleteResponsePromise).status()).toBe(200);
        await expect(page.getByText(/Alert Deleted Successfully/i)).toBeVisible();
        expect(deleteRequests).toBe(1);
    });

    test("deleting an alert also deletes its linked report", async ({ page, browser }) => {
        const title = fixtureAlertTitle("landslide");
        const reportDescription = fixtureReportDescription("landslide", 3);
        const alertCard = alertCardForTitle(page, title);
        await expect(alertCard).toBeVisible();
        await alertCard.getByRole("button", { name: `Delete ${title}` }).click();

        const confirmation = page.getByRole("alertdialog");
        const deleteResponsePromise = page.waitForResponse(response =>
            response.request().method() === "DELETE"
            && response.url().includes("/api/alerts/delete/")
        );
        await confirmation.getByRole("button", { name: /^Delete$/i }).click();
        expect((await deleteResponsePromise).status()).toBe(200);

        const observerPage = await browser.newPage();
        try {
            await login(observerPage, adminUser);
            await observerPage.goto("/reports");

            await expect(observerPage.getByText(reportDescription, { exact: true })).toHaveCount(0);
        } finally {
            await observerPage.close();
        }
    });

    test("deleted alert stays absent after a fresh admin login", async ({ page, browser }) => {
        const title = fixtureAlertTitle("wildfire");
        const alertCard = alertCardForTitle(page, title);
        await expect(alertCard).toBeVisible();
        await alertCard.getByRole("button", { name: `Delete ${title}` }).click();

        const confirmation = page.getByRole("alertdialog");
        const deleteResponsePromise = page.waitForResponse(response =>
            response.request().method() === "DELETE"
            && response.url().includes("/api/alerts/delete/")
        );
        await confirmation.getByRole("button", { name: /^Delete$/i }).click();
        expect((await deleteResponsePromise).status()).toBe(200);

        const observerPage = await browser.newPage();
        try {
            await login(observerPage, adminUser);
            await observerPage.goto("/alerts");

            await expect(observerPage.getByRole("heading", { name: /^Alerts$/i })).toBeVisible();
            await expect(observerPage.getByRole("heading", { name: title, exact: true })).toHaveCount(0);
        } finally {
            await observerPage.close();
        }
    });

});