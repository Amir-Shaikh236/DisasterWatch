/* eslint-disable */
import { expect, test } from "@playwright/test";
const backendBaseURL = (process.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');

let testUser;

const clearAll = async (request) => {
    const loginResponse = await request.post(`${backendBaseURL}/api/auth/login`, {
        data: { email: testUser.email, password: testUser.password },
        failOnStatusCode: false,
    });

    if (loginResponse.status() !== 200) return;

    const { accessToken } = await loginResponse.json();
    const deleteResponse = await request.post(`${backendBaseURL}/api/auth/user/delete`, {
        data: { email: testUser.email },
        headers: { Authorization: `Bearer ${accessToken}` },
        failOnStatusCode: false,
    });

    if (![200, 404].includes(deleteResponse.status())) {
        throw new Error(`Failed to delete E2E test user: ${deleteResponse.status()} ${await deleteResponse.text()}`);
    }
};

test.describe.serial('Dashboard Access and Functionality', () => {

    test.beforeAll(async ({ request }) => {

        testUser = {
            email: `e2e.login.${test.info().project.name}.${test.info().workerIndex}.${Date.now()}@disasterwatch.io`,
            password: 'SecurePassword123!',
            firstName: 'Admin',
            lastName: 'User'
        };

        await clearAll(request);

        const registerResponse = await request.post(`${backendBaseURL}/api/auth/register`, {
            data: testUser,
            failOnStatusCode: false,
        });

        if (![201, 403].includes(registerResponse.status())) {
            throw new Error(`Failed to create E2E test user: ${registerResponse.status()} ${await registerResponse.text()}`);
        }
    });

    test.afterAll(async ({ request }) => {
        await clearAll(request)
    });

    test.beforeEach(async ({ page }) => {
        const loginResponsePromise = page.waitForResponse(response =>
            response.url().includes('/api/auth/login')
        );

        await page.context().clearCookies();
        await page.goto('/');

        await page.getByLabel(/email/i).fill(testUser.email);
        await page.getByLabel('Password', { exact: true }).fill(testUser.password);
        await page.getByRole('button', { name: 'Login', exact: true }).click();

        const loginResponse = await loginResponsePromise;
        if (loginResponse.status() !== 200) {
            throw new Error(`Settings login failed: ${loginResponse.status()} ${await loginResponse.text()}`);
        }

        await expect(page).toHaveURL(/\/dashboard$/, { timeout: 15000 });
    });

    test('Verifying Dashboard Interactive Fields and Accessibilities', async ({ page }) => {

        await expect(page).toHaveURL(/\/dashboard$/)

        await expect(page.getByRole('heading', { name: /Dashboard/i })).toBeVisible()
        await expect(page.getByRole('button', { name: /submit report/i })).toBeVisible()
        await expect(page.getByRole('button', { name: /Image Analyzer/i })).toBeVisible()

        await expect(page.getByText(/Total Alerts with Reports/i)).toBeVisible()
        await expect(page.getByText('Total Alerts', { exact: true })).toBeVisible()
        await expect(page.getByText('Critical Alerts', { exact: true })).toBeVisible()
        await expect(page.getByRole('heading', { name: /critical Alert Near You/i })).toBeVisible()

    });

});
