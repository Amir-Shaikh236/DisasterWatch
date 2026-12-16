/* eslint-disable */
import { expect, test } from "@playwright/test";
const backendBaseURL = (process.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');

let testUser;
let emptyUser;
let ownerEmail;
let fixtureRunId;

const fixtureReportDescription = (disasterType, reportNumber) =>
    `[E2E ${fixtureRunId}] ${disasterType} report submitted by another user. Fixture report ${reportNumber}.`;

test.describe.serial('Report Access and Functionality', () => {

    test.beforeAll(async ({ request }) => {

        testUser = {
            email: `e2e.login.${test.info().project.name}.${test.info().workerIndex}.${Date.now()}@disasterwatch.io`,
            password: 'SecurePassword123!',
            firstName: 'Admin',
            lastName: 'User'
        };

        emptyUser = {
            email: `e2e.empty.${test.info().project.name}.${test.info().workerIndex}.${Date.now()}@disasterwatch.io`,
            password: 'SecurePassword123!',
            firstName: 'Empty',
            lastName: 'Reporter',
        };

        ownerEmail = `e2e.owner.${test.info().project.name}.${test.info().workerIndex}.${Date.now()}@disasterwatch.io`;
        fixtureRunId = `${test.info().project.name}-${test.info().workerIndex}-${Date.now()}`;

        const seedResponse = await request.post(`${backendBaseURL}/api/auth/test/seed-report-admin`, {
            data: {
                admin: testUser,
                ownerEmail,
                emptyUser,
                runId: fixtureRunId,
            },
            headers: { 'x-e2e-bypass-secret': process.env.E2E_BYPASS_SECRET || 'e2e-test-bypass' },
            failOnStatusCode: false,
        });

        if (seedResponse.status() !== 201) {
            throw new Error(`Failed to seed admin report fixtures: ${seedResponse.status()} ${await seedResponse.text()}`);
        }

        const seededFixtures = await seedResponse.json();
        if (seededFixtures.admin?.role !== 'admin'
            || seededFixtures.emptyUser?.role !== 'user'
            || seededFixtures.reports?.length !== 12
            || seededFixtures.alerts?.length !== 12) {
            throw new Error('E2E admin fixture setup returned incomplete data');
        }
    });

    test.afterAll(async ({ request }) => {
        const cleanupResponse = await request.post(`${backendBaseURL}/api/auth/test/cleanup-report-admin`, {
            data: {
                adminEmail: testUser.email,
                ownerEmail,
                emptyUserEmail: emptyUser.email,
                runId: fixtureRunId,
            },
            headers: { 'x-e2e-bypass-secret': process.env.E2E_BYPASS_SECRET || 'e2e-test-bypass' },
            failOnStatusCode: false,
        });

        if (cleanupResponse.status() !== 200) {
            throw new Error(`Failed to clean up E2E admin fixtures: ${cleanupResponse.status()} ${await cleanupResponse.text()}`);
        }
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
        await page.goto('/reports');
    });

    test('Verifying Report Interactive Fields and Accessibilities', async ({ page }) => {

        await expect(page).toHaveURL(/\/reports$/)

        await expect(page.getByRole('heading', { name: /Your Reports/i })).toBeVisible()
        await expect(page.getByRole('button', { name: /submit report/i })).toBeVisible()

        await expect(page.getByText(/Total Reports/i)).toBeVisible()
        await expect(page.getByText('Verified Reports', { exact: true })).toBeVisible()
        await expect(page.getByText('Unverified Reports', { exact: true })).toBeVisible()
        await expect(page.getByText('Under Investigation', { exact: true })).toBeVisible()

    });

    test('Accessibility: Report Dialog Interactive and accessible fields', async ({ page }) => {
        await expect(page).toHaveURL(/\/reports$/)
        await expect(page.getByRole('heading', { name: /Your Reports/i })).toBeVisible()

        const analyzerBtn = page.getByRole('button', { name: /submit Report/i })
        await expect(analyzerBtn).toBeVisible()
        await analyzerBtn.click();

        await expect(page.getByRole('heading', { name: /submit disaster report/i })).toBeVisible()

        const disasterType = page.getByRole('combobox', { name: /disaster Type/i });
        await expect(disasterType).toBeVisible();

        const description = page.getByLabel(/Description/i);
        await expect(description).toBeVisible()

        const location = page.getByLabel(/location/i)
        await expect(location).toBeVisible();

        const submitBtn = page.getByRole('button', { name: /submit/i })
        await expect(submitBtn).toBeVisible()

        const cancelBtn = page.getByRole('button', { name: /cancel/i })
        await expect(cancelBtn).toBeVisible();

        const resetBtn = page.getByRole('button', { name: /reset/i })
        await expect(resetBtn).toBeVisible();

        await page.getByLabel(/report images/i).setInputFiles({
            name: 'test-img.png',
            mimeType: 'image/png',
            buffer: Buffer.from('mock image content'),
        });

        await expect(page.getByText(/test-img.png/i)).toBeVisible()
    });

    test('Success: Report Analyzer WorkFlow and Response', async ({ page }) => {

        await page.route('https://maps.googleapis.com/maps/api/js**', route => route.fulfill({
            contentType: 'application/javascript',
            body: `
                google.maps.importLibrary = async (libraryName) => {
                    if (libraryName !== 'places') return {};
                    return {
                        AutocompleteSessionToken: class {},
                        AutocompleteSuggestion: {
                            fetchAutocompleteSuggestions: async () => ({
                                suggestions: [{
                                    placePrediction: {
                                        placeId: 'test-place-id',
                                        mainText: { toString: () => 'Katraj' },
                                        secondaryText: { toString: () => 'Pune, Maharashtra' },
                                        toPlace: () => ({
                                            fetchFields: async () => {},
                                            id: 'test-place-id',
                                            displayName: 'Katraj',
                                            formattedAddress: 'Katraj, Pune, Maharashtra',
                                            location: {
                                                lat: () => 18.45,
                                                lng: () => 73.86,
                                            },
                                        }),
                                    },
                                }],
                            }),
                        },
                    };
                };
                google.maps.__ib__();
            `,
        }));

        const reportPromise = page.waitForResponse(response => response.url().includes('/api/reports/add'))

        await page.route('**/api/reports/add', route => route.fulfill({
            status: 201,
            contentType: 'application/json',
            body: JSON.stringify({
                status: 'created',
                message: 'Report Submitted Successfully',
                report: {
                    disasterType: 'flood',
                    description: 'Water levels have risen above 3 feet, submerging residential streets. Multiple families have been evacuated by local rescue teams.',
                    location: {
                        type: 'Point',
                        coordinates: [73.86, 18.45],
                        address: "Katraj, Pune, Maharashtra"
                    },
                    status: 'verified'
                },

                alert: {
                    title: 'Water levels have risen above 3 feet, submerging residential streets. Multiple families have been evacuated by local rescue teams.',
                    disasterType: 'flood',
                    description: 'Water levels have risen above 3 feet, submerging residential streets. Multiple families have been evacuated by local rescue teams.',
                    location: {
                        type: 'Point',
                        coordinates: [73.86, 18.45],
                        address: "Katraj, Pune, Maharashtra"
                    },
                    severity: 'critical',
                    confidence: 95,
                    status: 'active',
                    source: 'report',
                    sourceCount: 1,
                },
            })
        }))

        await expect(page).toHaveURL(/\/reports$/)
        await expect(page.getByRole('heading', { name: /Your Reports/i })).toBeVisible()

        const analyzerBtn = page.getByRole('button', { name: /submit Report/i })
        await expect(analyzerBtn).toBeVisible()
        await analyzerBtn.click();

        await expect(page.getByRole('heading', { name: /submit disaster report/i })).toBeVisible()

        const disasterType = page.getByRole('combobox', { name: /disaster Type/i });
        await expect(disasterType).toBeVisible();
        await disasterType.click()
        await page.getByRole('option', { name: /flood/i }).click()

        const description = page.getByLabel(/Description/i);
        await expect(description).toBeVisible()

        await description.fill("Water levels have risen above 3 feet, submerging residential streets. Multiple families have been evacuated by local rescue teams.")

        const Location = page.getByLabel(/location/i)
        await expect(Location).toBeVisible();

        await Location.fill('Katraj')
        await page.getByRole('button', { name: /Katraj Pune, Maharashtra/i }).click()

        const submitBtn = page.getByRole('button', { name: /submit/i })
        await expect(submitBtn).toBeVisible()

        const cancelBtn = page.getByRole('button', { name: /cancel/i })
        await expect(cancelBtn).toBeVisible();

        const resetBtn = page.getByRole('button', { name: /reset/i })
        await expect(resetBtn).toBeVisible();

        await page.getByLabel(/report images/i).setInputFiles({
            name: 'test-img.png',
            mimeType: 'image/png',
            buffer: Buffer.from('mock image content'),
        });

        await expect(page.getByText(/test-img.png/i)).toBeVisible()
        await submitBtn.click();

        const reportResponse = await reportPromise;
        expect(reportResponse.status()).toBe(201)

        await expect(page.getByText(/Report Submitted Successfully/i)).toBeVisible();
        await expect(page).toHaveURL(/\/alerts$/);

    });

    test('AI Failure: Report Analyzer WorkFlow and Response', async ({ page }) => {

        await page.route('https://maps.googleapis.com/maps/api/js**', route => route.fulfill({
            contentType: 'application/javascript',
            body: `
                google.maps.importLibrary = async (libraryName) => {
                    if (libraryName !== 'places') return {};
                    return {
                        AutocompleteSessionToken: class {},
                        AutocompleteSuggestion: {
                            fetchAutocompleteSuggestions: async () => ({
                                suggestions: [{
                                    placePrediction: {
                                        placeId: 'test-place-id',
                                        mainText: { toString: () => 'Katraj' },
                                        secondaryText: { toString: () => 'Pune, Maharashtra' },
                                        toPlace: () => ({
                                            fetchFields: async () => {},
                                            id: 'test-place-id',
                                            displayName: 'Katraj',
                                            formattedAddress: 'Katraj, Pune, Maharashtra',
                                            location: {
                                                lat: () => 18.45,
                                                lng: () => 73.86,
                                            },
                                        }),
                                    },
                                }],
                            }),
                        },
                    };
                };
                google.maps.__ib__();
            `,
        }));

        const reportPromise = page.waitForResponse(response => response.url().includes('/api/reports/add'))

        await page.route('**/api/reports/add', route => route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: JSON.stringify({
                message: 'AI verification is temporarily unavailable. Please try again in a minute.'
            })
        }))

        await expect(page).toHaveURL(/\/reports$/)
        await expect(page.getByRole('heading', { name: /Your Reports/i })).toBeVisible()

        const analyzerBtn = page.getByRole('button', { name: /submit Report/i })
        await expect(analyzerBtn).toBeVisible()
        await analyzerBtn.click();

        await expect(page.getByRole('heading', { name: /submit disaster report/i })).toBeVisible()

        const disasterType = page.getByRole('combobox', { name: /disaster Type/i });
        await expect(disasterType).toBeVisible();
        await disasterType.click()
        await page.getByRole('option', { name: /flood/i }).click()

        const description = page.getByLabel(/Description/i);
        await expect(description).toBeVisible()

        await description.fill("Water levels have risen above 3 feet, submerging residential streets. Multiple families have been evacuated by local rescue teams.")

        const Location = page.getByLabel(/location/i)
        await expect(Location).toBeVisible();

        await Location.fill('Katraj')
        await page.getByRole('button', { name: /Katraj Pune, Maharashtra/i }).click()

        const submitBtn = page.getByRole('button', { name: /submit/i })
        await expect(submitBtn).toBeVisible()

        const cancelBtn = page.getByRole('button', { name: /cancel/i })
        await expect(cancelBtn).toBeVisible();

        const resetBtn = page.getByRole('button', { name: /reset/i })
        await expect(resetBtn).toBeVisible();

        await page.getByLabel(/report images/i).setInputFiles({
            name: 'test-img.png',
            mimeType: 'image/png',
            buffer: Buffer.from('mock image content'),
        });

        await expect(page.getByText(/test-img.png/i)).toBeVisible()
        await submitBtn.click();

        const reportResponse = await reportPromise;
        expect(reportResponse.status()).toBe(503)

        await expect(page.getByText(/AI verification is temporarily unavailable. Please try again in a minute./i)).toBeVisible();
        await expect(page).toHaveURL(/\/reports$/);

    });

    test('Server Failure: Report Analyzer WorkFlow and Response', async ({ page }) => {

        await page.route('https://maps.googleapis.com/maps/api/js**', route => route.fulfill({
            contentType: 'application/javascript',
            body: `
                google.maps.importLibrary = async (libraryName) => {
                    if (libraryName !== 'places') return {};
                    return {
                        AutocompleteSessionToken: class {},
                        AutocompleteSuggestion: {
                            fetchAutocompleteSuggestions: async () => ({
                                suggestions: [{
                                    placePrediction: {
                                        placeId: 'test-place-id',
                                        mainText: { toString: () => 'Katraj' },
                                        secondaryText: { toString: () => 'Pune, Maharashtra' },
                                        toPlace: () => ({
                                            fetchFields: async () => {},
                                            id: 'test-place-id',
                                            displayName: 'Katraj',
                                            formattedAddress: 'Katraj, Pune, Maharashtra',
                                            location: {
                                                lat: () => 18.45,
                                                lng: () => 73.86,
                                            },
                                        }),
                                    },
                                }],
                            }),
                        },
                    };
                };
                google.maps.__ib__();
            `,
        }));

        const reportPromise = page.waitForResponse(response => response.url().includes('/api/reports/add'))

        await page.route('**/api/reports/add', route => route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({
                message: 'Server Failed to Proceed. Try Again!'
            })
        }))

        await expect(page).toHaveURL(/\/reports$/)
        await expect(page.getByRole('heading', { name: /Your Reports/i })).toBeVisible()

        const analyzerBtn = page.getByRole('button', { name: /submit Report/i })
        await expect(analyzerBtn).toBeVisible()
        await analyzerBtn.click();

        await expect(page.getByRole('heading', { name: /submit disaster report/i })).toBeVisible()

        const disasterType = page.getByRole('combobox', { name: /disaster Type/i });
        await expect(disasterType).toBeVisible();
        await disasterType.click()
        await page.getByRole('option', { name: /flood/i }).click()

        const description = page.getByLabel(/Description/i);
        await expect(description).toBeVisible()

        await description.fill("Water levels have risen above 3 feet, submerging residential streets. Multiple families have been evacuated by local rescue teams.")

        const Location = page.getByLabel(/location/i)
        await expect(Location).toBeVisible();

        await Location.fill('Katraj')
        await page.getByRole('button', { name: /Katraj Pune, Maharashtra/i }).click()

        const submitBtn = page.getByRole('button', { name: /submit/i })
        await expect(submitBtn).toBeVisible()

        const cancelBtn = page.getByRole('button', { name: /cancel/i })
        await expect(cancelBtn).toBeVisible();

        const resetBtn = page.getByRole('button', { name: /reset/i })
        await expect(resetBtn).toBeVisible();

        await page.getByLabel(/report images/i).setInputFiles({
            name: 'test-img.png',
            mimeType: 'image/png',
            buffer: Buffer.from('mock image content'),
        });

        await expect(page.getByText(/test-img.png/i)).toBeVisible()
        await submitBtn.click();

        const reportResponse = await reportPromise;
        expect(reportResponse.status()).toBe(500)

        await expect(page.getByText(/Server Failed to Proceed. Try Again!/i)).toBeVisible();
        await expect(page).toHaveURL(/\/reports$/);

    });

    test("Required Field: DisasterType is a required field without it doesn't hit the API", async ({ page }) => {

        let reportRequest = 0;

        await page.route('https://maps.googleapis.com/maps/api/js**', route => route.fulfill({
            contentType: 'application/javascript',
            body: `
                google.maps.importLibrary = async (libraryName) => {
                    if (libraryName !== 'places') return {};
                    return {
                        AutocompleteSessionToken: class {},
                        AutocompleteSuggestion: {
                            fetchAutocompleteSuggestions: async () => ({
                                suggestions: [{
                                    placePrediction: {
                                        placeId: 'test-place-id',
                                        mainText: { toString: () => 'Katraj' },
                                        secondaryText: { toString: () => 'Pune, Maharashtra' },
                                        toPlace: () => ({
                                            fetchFields: async () => {},
                                            id: 'test-place-id',
                                            displayName: 'Katraj',
                                            formattedAddress: 'Katraj, Pune, Maharashtra',
                                            location: {
                                                lat: () => 18.45,
                                                lng: () => 73.86,
                                            },
                                        }),
                                    },
                                }],
                            }),
                        },
                    };
                };
                google.maps.__ib__();
            `,
        }));

        page.on('request', request => {
            if (request.method() === 'POST' && request.url().includes('/api/reports/add')) reportRequest++;
        })

        await expect(page).toHaveURL(/\/reports$/)
        await expect(page.getByRole('heading', { name: /Your Reports/i })).toBeVisible()

        const analyzerBtn = page.getByRole('button', { name: /submit Report/i })
        await expect(analyzerBtn).toBeVisible()
        await analyzerBtn.click();

        await expect(page.getByRole('heading', { name: /submit disaster report/i })).toBeVisible()

        const disasterType = page.getByRole('combobox', { name: /disaster Type/i });
        await expect(disasterType).toBeVisible();

        const description = page.getByLabel(/Description/i);
        await expect(description).toBeVisible()

        await description.fill("Water levels have risen above 3 feet, submerging residential streets. Multiple families have been evacuated by local rescue teams.")

        const Location = page.getByLabel(/location/i)
        await expect(Location).toBeVisible();

        await Location.fill('Katraj')
        await page.getByRole('button', { name: /Katraj Pune, Maharashtra/i }).click()

        const submitBtn = page.getByRole('button', { name: /submit/i })
        await expect(submitBtn).toBeVisible()

        await page.getByLabel(/report images/i).setInputFiles({
            name: 'test-img.png',
            mimeType: 'image/png',
            buffer: Buffer.from('mock image content'),
        });

        await expect(page.getByText(/test-img.png/i)).toBeVisible()
        await submitBtn.click();

        await expect(page.getByText(/Please Select a Disaster Type/i)).toBeVisible();
        expect(reportRequest).toBe(0);
        await expect(page).toHaveURL(/\/reports$/);

    });

    test("Required Field: Description is a required field without it doesn't hit the API", async ({ page }) => {

        let reportRequest = 0;

        await page.route('https://maps.googleapis.com/maps/api/js**', route => route.fulfill({
            contentType: 'application/javascript',
            body: `
                google.maps.importLibrary = async (libraryName) => {
                    if (libraryName !== 'places') return {};
                    return {
                        AutocompleteSessionToken: class {},
                        AutocompleteSuggestion: {
                            fetchAutocompleteSuggestions: async () => ({
                                suggestions: [{
                                    placePrediction: {
                                        placeId: 'test-place-id',
                                        mainText: { toString: () => 'Katraj' },
                                        secondaryText: { toString: () => 'Pune, Maharashtra' },
                                        toPlace: () => ({
                                            fetchFields: async () => {},
                                            id: 'test-place-id',
                                            displayName: 'Katraj',
                                            formattedAddress: 'Katraj, Pune, Maharashtra',
                                            location: {
                                                lat: () => 18.45,
                                                lng: () => 73.86,
                                            },
                                        }),
                                    },
                                }],
                            }),
                        },
                    };
                };
                google.maps.__ib__();
            `,
        }));

        page.on('request', request => {
            if (request.method() === 'POST' && request.url().includes('/api/reports/add')) reportRequest++;
        });

        await expect(page).toHaveURL(/\/reports$/)
        await expect(page.getByRole('heading', { name: /Your Reports/i })).toBeVisible()

        const analyzerBtn = page.getByRole('button', { name: /submit Report/i })
        await expect(analyzerBtn).toBeVisible()
        await analyzerBtn.click();

        await expect(page.getByRole('heading', { name: /submit disaster report/i })).toBeVisible()

        const disasterType = page.getByRole('combobox', { name: /disaster Type/i });
        await expect(disasterType).toBeVisible();
        await disasterType.click()
        await page.getByRole('option', { name: /flood/i }).click()

        const description = page.getByLabel(/Description/i);
        await expect(description).toBeVisible()

        const Location = page.getByLabel(/location/i)
        await expect(Location).toBeVisible();

        await Location.fill('Katraj')
        await page.getByRole('button', { name: /Katraj Pune, Maharashtra/i }).click()

        const submitBtn = page.getByRole('button', { name: /submit/i })
        await expect(submitBtn).toBeVisible()

        await page.getByLabel(/report images/i).setInputFiles({
            name: 'test-img.png',
            mimeType: 'image/png',
            buffer: Buffer.from('mock image content'),
        });

        await expect(page.getByText(/test-img.png/i)).toBeVisible()
        await submitBtn.click();

        await expect(page.getByText(/Description must be atleast 24 characters/i)).toBeVisible();
        expect(reportRequest).toBe(0);
        await expect(page).toHaveURL(/\/reports$/);

    });

    test("Required Field: Location is a required field without it doesn't hit the API", async ({ page }) => {

        let reportRequest = 0;

        await page.route('https://maps.googleapis.com/maps/api/js**', route => route.fulfill({
            contentType: 'application/javascript',
            body: `
                google.maps.importLibrary = async (libraryName) => {
                    if (libraryName !== 'places') return {};
                    return {
                        AutocompleteSessionToken: class {},
                        AutocompleteSuggestion: {
                            fetchAutocompleteSuggestions: async () => ({
                                suggestions: [{
                                    placePrediction: {
                                        placeId: 'test-place-id',
                                        mainText: { toString: () => 'Katraj' },
                                        secondaryText: { toString: () => 'Pune, Maharashtra' },
                                        toPlace: () => ({
                                            fetchFields: async () => {},
                                            id: 'test-place-id',
                                            displayName: 'Katraj',
                                            formattedAddress: 'Katraj, Pune, Maharashtra',
                                            location: {
                                                lat: () => 18.45,
                                                lng: () => 73.86,
                                            },
                                        }),
                                    },
                                }],
                            }),
                        },
                    };
                };
                google.maps.__ib__();
            `,
        }));

        page.on('request', request => {
            if (request.method() === 'POST' && request.url().includes('/api/reports/add')) reportRequest++;
        });

        await expect(page).toHaveURL(/\/reports$/)
        await expect(page.getByRole('heading', { name: /Your Reports/i })).toBeVisible()

        const analyzerBtn = page.getByRole('button', { name: /submit Report/i })
        await expect(analyzerBtn).toBeVisible()
        await analyzerBtn.click();

        await expect(page.getByRole('heading', { name: /submit disaster report/i })).toBeVisible()

        const disasterType = page.getByRole('combobox', { name: /disaster Type/i });
        await expect(disasterType).toBeVisible();
        await disasterType.click()
        await page.getByRole('option', { name: /flood/i }).click()

        const description = page.getByLabel(/Description/i);
        await expect(description).toBeVisible()

        await description.fill("Water levels have risen above 3 feet, submerging residential streets. Multiple families have been evacuated by local rescue teams.")

        const Location = page.getByLabel(/location/i)
        await expect(Location).toBeVisible();

        const submitBtn = page.getByRole('button', { name: /submit/i })
        await expect(submitBtn).toBeVisible()

        await page.getByLabel(/report images/i).setInputFiles({
            name: 'test-img.png',
            mimeType: 'image/png',
            buffer: Buffer.from('mock image content'),
        });

        await expect(page.getByText(/test-img.png/i)).toBeVisible()
        await submitBtn.click();

        await expect(page.getByText(/Please Select a Location/i)).toBeVisible();
        expect(reportRequest).toBe(0);
        await expect(page).toHaveURL(/\/reports$/);

    });

    test('Non-Required Field: Image is not required so without it you can submit a report', async ({ page }) => {

        let reportRequest = 0;

        await page.route('https://maps.googleapis.com/maps/api/js**', route => route.fulfill({
            contentType: 'application/javascript',
            body: `
                google.maps.importLibrary = async (libraryName) => {
                    if (libraryName !== 'places') return {};
                    return {
                        AutocompleteSessionToken: class {},
                        AutocompleteSuggestion: {
                            fetchAutocompleteSuggestions: async () => ({
                                suggestions: [{
                                    placePrediction: {
                                        placeId: 'test-place-id',
                                        mainText: { toString: () => 'Katraj' },
                                        secondaryText: { toString: () => 'Pune, Maharashtra' },
                                        toPlace: () => ({
                                            fetchFields: async () => {},
                                            id: 'test-place-id',
                                            displayName: 'Katraj',
                                            formattedAddress: 'Katraj, Pune, Maharashtra',
                                            location: {
                                                lat: () => 18.45,
                                                lng: () => 73.86,
                                            },
                                        }),
                                    },
                                }],
                            }),
                        },
                    };
                };
                google.maps.__ib__();
            `,
        }));

        page.on('request', request => {
            if (request.method() === 'POST' && request.url().includes('/api/reports/add')) reportRequest++;
        });

        const reportPromise = page.waitForResponse(response => response.url().includes('/api/reports/add'))

        await page.route('**/api/reports/add', route => route.fulfill({
            status: 201,
            contentType: 'application/json',
            body: JSON.stringify({
                status: 'created',
                message: 'Report Submitted Successfully',
                report: {
                    disasterType: 'flood',
                    description: 'Water levels have risen above 3 feet, submerging residential streets. Multiple families have been evacuated by local rescue teams.',
                    location: {
                        type: 'Point',
                        coordinates: [73.86, 18.45],
                        address: "Katraj, Pune, Maharashtra"
                    },
                    status: 'verified'
                },

                alert: {
                    title: 'Water levels have risen above 3 feet, submerging residential streets. Multiple families have been evacuated by local rescue teams.',
                    disasterType: 'flood',
                    description: 'Water levels have risen above 3 feet, submerging residential streets. Multiple families have been evacuated by local rescue teams.',
                    location: {
                        type: 'Point',
                        coordinates: [73.86, 18.45],
                        address: "Katraj, Pune, Maharashtra"
                    },
                    severity: 'critical',
                    confidence: 95,
                    status: 'active',
                    source: 'report',
                    sourceCount: 1,
                },
            })
        }))

        await expect(page).toHaveURL(/\/reports$/)
        await expect(page.getByRole('heading', { name: /Your Reports/i })).toBeVisible()

        const analyzerBtn = page.getByRole('button', { name: /submit Report/i })
        await expect(analyzerBtn).toBeVisible()
        await analyzerBtn.click();

        await expect(page.getByRole('heading', { name: /submit disaster report/i })).toBeVisible()

        const disasterType = page.getByRole('combobox', { name: /disaster Type/i });
        await expect(disasterType).toBeVisible();
        await disasterType.click()
        await page.getByRole('option', { name: /flood/i }).click()

        const description = page.getByLabel(/Description/i);
        await expect(description).toBeVisible()

        await description.fill("Water levels have risen above 3 feet, submerging residential streets. Multiple families have been evacuated by local rescue teams.")

        const Location = page.getByLabel(/location/i)
        await expect(Location).toBeVisible();

        await Location.fill('Katraj')
        await page.getByRole('button', { name: /Katraj Pune, Maharashtra/i }).click()

        const submitBtn = page.getByRole('button', { name: /submit/i })
        await expect(submitBtn).toBeVisible()

        const cancelBtn = page.getByRole('button', { name: /cancel/i })
        await expect(cancelBtn).toBeVisible();

        const resetBtn = page.getByRole('button', { name: /reset/i })
        await expect(resetBtn).toBeVisible();

        await submitBtn.click();

        const reportResponse = await reportPromise;
        expect(reportResponse.status()).toBe(201)

        await expect(page.getByText(/Report Submitted Successfully/i)).toBeVisible();
        await expect(page).toHaveURL(/\/alerts$/);

    });

    test('Request Count: Report Analyzer hitting 1 request on ONE or Multiple clicks', async ({ page }) => {

        let reportRequest = 0;

        await page.route('https://maps.googleapis.com/maps/api/js**', route => route.fulfill({
            contentType: 'application/javascript',
            body: `
                google.maps.importLibrary = async (libraryName) => {
                    if (libraryName !== 'places') return {};
                    return {
                        AutocompleteSessionToken: class {},
                        AutocompleteSuggestion: {
                            fetchAutocompleteSuggestions: async () => ({
                                suggestions: [{
                                    placePrediction: {
                                        placeId: 'test-place-id',
                                        mainText: { toString: () => 'Katraj' },
                                        secondaryText: { toString: () => 'Pune, Maharashtra' },
                                        toPlace: () => ({
                                            fetchFields: async () => {},
                                            id: 'test-place-id',
                                            displayName: 'Katraj',
                                            formattedAddress: 'Katraj, Pune, Maharashtra',
                                            location: {
                                                lat: () => 18.45,
                                                lng: () => 73.86,
                                            },
                                        }),
                                    },
                                }],
                            }),
                        },
                    };
                };
                google.maps.__ib__();
            `,
        }));

        const reportPromise = page.waitForResponse(response => response.url().includes('/api/reports/add'))

        await page.route('**/api/reports/add', route => route.fulfill({
            status: 201,
            contentType: 'application/json',
            body: JSON.stringify({
                status: 'created',
                message: 'Report Submitted Successfully',
                report: {
                    disasterType: 'flood',
                    description: 'Water levels have risen above 3 feet, submerging residential streets. Multiple families have been evacuated by local rescue teams.',
                    location: {
                        type: 'Point',
                        coordinates: [73.86, 18.45],
                        address: "Katraj, Pune, Maharashtra"
                    },
                    status: 'verified'
                },

                alert: {
                    title: 'Water levels have risen above 3 feet, submerging residential streets. Multiple families have been evacuated by local rescue teams.',
                    disasterType: 'flood',
                    description: 'Water levels have risen above 3 feet, submerging residential streets. Multiple families have been evacuated by local rescue teams.',
                    location: {
                        type: 'Point',
                        coordinates: [73.86, 18.45],
                        address: "Katraj, Pune, Maharashtra"
                    },
                    severity: 'critical',
                    confidence: 95,
                    status: 'active',
                    source: 'report',
                    sourceCount: 1,
                },
            })
        }))

        page.on('request', request => {
            if (request.method() === 'POST' && request.url().includes('/api/reports/add')) reportRequest++;
        })

        await expect(page).toHaveURL(/\/reports$/)
        await expect(page.getByRole('heading', { name: /Your Reports/i })).toBeVisible()

        const analyzerBtn = page.getByRole('button', { name: /submit Report/i })
        await expect(analyzerBtn).toBeVisible()
        await analyzerBtn.click();

        await expect(page.getByRole('heading', { name: /submit disaster report/i })).toBeVisible()

        const disasterType = page.getByRole('combobox', { name: /disaster Type/i });
        await expect(disasterType).toBeVisible();
        await disasterType.click()
        await page.getByRole('option', { name: /flood/i }).click()

        const description = page.getByLabel(/Description/i);
        await expect(description).toBeVisible()

        await description.fill("Water levels have risen above 3 feet, submerging residential streets. Multiple families have been evacuated by local rescue teams.")

        const Location = page.getByLabel(/location/i)
        await expect(Location).toBeVisible();

        await Location.fill('Katraj')
        await page.getByRole('button', { name: /Katraj Pune, Maharashtra/i }).click()

        const submitBtn = page.getByRole('button', { name: /submit/i })
        await expect(submitBtn).toBeVisible()

        const cancelBtn = page.getByRole('button', { name: /cancel/i })
        await expect(cancelBtn).toBeVisible();

        const resetBtn = page.getByRole('button', { name: /reset/i })
        await expect(resetBtn).toBeVisible();

        await page.getByLabel(/report images/i).setInputFiles({
            name: 'test-img.png',
            mimeType: 'image/png',
            buffer: Buffer.from('mock image content'),
        });

        await expect(page.getByText(/test-img.png/i)).toBeVisible()
        await submitBtn.dblclick();

        const reportResponse = await reportPromise;
        expect(reportResponse.status()).toBe(201)

        await expect(page.getByText(/Report Submitted Successfully/i)).toBeVisible();
        await expect(page).toHaveURL(/\/alerts$/);
        expect(reportRequest).toBe(1);

    });

    test('Reset Report: Report Analyzer Should reset every field to empty', async ({ page }) => {

        await page.route('https://maps.googleapis.com/maps/api/js**', route => route.fulfill({
            contentType: 'application/javascript',
            body: `
                google.maps.importLibrary = async (libraryName) => {
                    if (libraryName !== 'places') return {};
                    return {
                        AutocompleteSessionToken: class {},
                        AutocompleteSuggestion: {
                            fetchAutocompleteSuggestions: async () => ({
                                suggestions: [{
                                    placePrediction: {
                                        placeId: 'test-place-id',
                                        mainText: { toString: () => 'Katraj' },
                                        secondaryText: { toString: () => 'Pune, Maharashtra' },
                                        toPlace: () => ({
                                            fetchFields: async () => {},
                                            id: 'test-place-id',
                                            displayName: 'Katraj',
                                            formattedAddress: 'Katraj, Pune, Maharashtra',
                                            location: {
                                                lat: () => 18.45,
                                                lng: () => 73.86,
                                            },
                                        }),
                                    },
                                }],
                            }),
                        },
                    };
                };
                google.maps.__ib__();
            `,
        }));

        await expect(page).toHaveURL(/\/reports$/)
        await expect(page.getByRole('heading', { name: /Your Reports/i })).toBeVisible()

        const analyzerBtn = page.getByRole('button', { name: /submit Report/i })
        await expect(analyzerBtn).toBeVisible()
        await analyzerBtn.click();

        await expect(page.getByRole('heading', { name: /submit disaster report/i })).toBeVisible()

        const disasterType = page.getByRole('combobox', { name: /disaster Type/i });
        await expect(disasterType).toBeVisible();
        await disasterType.click()
        await page.getByRole('option', { name: /flood/i }).click()

        const description = page.getByLabel(/Description/i);
        await expect(description).toBeVisible()

        await description.fill("Water levels have risen above 3 feet, submerging residential streets. Multiple families have been evacuated by local rescue teams.")

        const Location = page.getByLabel(/location/i)
        await expect(Location).toBeVisible();

        await Location.fill('Katraj')
        await page.getByRole('button', { name: /Katraj Pune, Maharashtra/i }).click()

        const submitBtn = page.getByRole('button', { name: /submit/i })
        await expect(submitBtn).toBeVisible()

        const cancelBtn = page.getByRole('button', { name: /cancel/i })
        await expect(cancelBtn).toBeVisible();

        const resetBtn = page.getByRole('button', { name: /reset/i })
        await expect(resetBtn).toBeVisible();

        await page.getByLabel(/report images/i).setInputFiles({
            name: 'test-img.png',
            mimeType: 'image/png',
            buffer: Buffer.from('mock image content'),
        });

        await expect(page.getByText(/test-img.png/i)).toBeVisible()
        await resetBtn.click();

        await expect(disasterType).toContainText(/select disaster type/i)
        await expect(description).toHaveValue('')
        await expect(Location).toHaveValue('')
        await expect(page.getByText(/test-img.png/i)).not.toBeVisible()

    });

    test('Close Report: Report Analyzer Should reset every field to empty after closing form', async ({ page }) => {

        await page.route('https://maps.googleapis.com/maps/api/js**', route => route.fulfill({
            contentType: 'application/javascript',
            body: `
                google.maps.importLibrary = async (libraryName) => {
                    if (libraryName !== 'places') return {};
                    return {
                        AutocompleteSessionToken: class {},
                        AutocompleteSuggestion: {
                            fetchAutocompleteSuggestions: async () => ({
                                suggestions: [{
                                    placePrediction: {
                                        placeId: 'test-place-id',
                                        mainText: { toString: () => 'Katraj' },
                                        secondaryText: { toString: () => 'Pune, Maharashtra' },
                                        toPlace: () => ({
                                            fetchFields: async () => {},
                                            id: 'test-place-id',
                                            displayName: 'Katraj',
                                            formattedAddress: 'Katraj, Pune, Maharashtra',
                                            location: {
                                                lat: () => 18.45,
                                                lng: () => 73.86,
                                            },
                                        }),
                                    },
                                }],
                            }),
                        },
                    };
                };
                google.maps.__ib__();
            `,
        }));

        await expect(page).toHaveURL(/\/reports$/)
        await expect(page.getByRole('heading', { name: /Your Reports/i })).toBeVisible()

        const analyzerBtn = page.getByRole('button', { name: /submit Report/i })
        await expect(analyzerBtn).toBeVisible()
        await analyzerBtn.click();

        await expect(page.getByRole('heading', { name: /submit disaster report/i })).toBeVisible()

        const disasterType = page.getByRole('combobox', { name: /disaster Type/i });
        await expect(disasterType).toBeVisible();
        await disasterType.click()
        await page.getByRole('option', { name: /flood/i }).click()

        const description = page.getByLabel(/Description/i);
        await expect(description).toBeVisible()

        await description.fill("Water levels have risen above 3 feet, submerging residential streets. Multiple families have been evacuated by local rescue teams.")

        const Location = page.getByLabel(/location/i)
        await expect(Location).toBeVisible();

        await Location.fill('Katraj')
        await page.getByRole('button', { name: /Katraj Pune, Maharashtra/i }).click()

        const submitBtn = page.getByRole('button', { name: /submit/i })
        await expect(submitBtn).toBeVisible()

        const cancelBtn = page.getByRole('button', { name: /cancel/i })
        await expect(cancelBtn).toBeVisible();

        const resetBtn = page.getByRole('button', { name: /reset/i })
        await expect(resetBtn).toBeVisible();

        await page.getByLabel(/report images/i).setInputFiles({
            name: 'test-img.png',
            mimeType: 'image/png',
            buffer: Buffer.from('mock image content'),
        });

        await expect(page.getByText(/test-img.png/i)).toBeVisible()
        await cancelBtn.click();

        await expect(page.getByRole('heading', { name: /submit disaster report/i })).not.toBeVisible()

        await analyzerBtn.click();
        await expect(page.getByRole('heading', { name: /submit disaster report/i })).toBeVisible()

        await expect(disasterType).toContainText(/select disaster type/i)
        await expect(description).toHaveValue('')
        await expect(Location).toHaveValue('')

    });

    test('Loading State: Report Analyzer Loading state during verification', async ({ page }) => {

        await page.route('https://maps.googleapis.com/maps/api/js**', route => route.fulfill({
            contentType: 'application/javascript',
            body: `
                google.maps.importLibrary = async (libraryName) => {
                    if (libraryName !== 'places') return {};
                    return {
                        AutocompleteSessionToken: class {},
                        AutocompleteSuggestion: {
                            fetchAutocompleteSuggestions: async () => ({
                                suggestions: [{
                                    placePrediction: {
                                        placeId: 'test-place-id',
                                        mainText: { toString: () => 'Katraj' },
                                        secondaryText: { toString: () => 'Pune, Maharashtra' },
                                        toPlace: () => ({
                                            fetchFields: async () => {},
                                            id: 'test-place-id',
                                            displayName: 'Katraj',
                                            formattedAddress: 'Katraj, Pune, Maharashtra',
                                            location: {
                                                lat: () => 18.45,
                                                lng: () => 73.86,
                                            },
                                        }),
                                    },
                                }],
                            }),
                        },
                    };
                };
                google.maps.__ib__();
            `,
        }));

        const reportPromise = page.waitForResponse(response => response.url().includes('/api/reports/add'))

        await page.route('**/api/reports/add', async route => {
            await new Promise(resolve => setTimeout(resolve, 200))
            await route.fulfill({
                status: 201,
                contentType: 'application/json',
                body: JSON.stringify({
                    analysis: {
                        isDisaster: true,
                        disasterType: 'flood',
                        severity: 'high',
                        description: 'potential disaster detected',
                        confidence: 0.95,
                    },
                }),
            })
        })

        await expect(page).toHaveURL(/\/reports$/)
        await expect(page.getByRole('heading', { name: /Your Reports/i })).toBeVisible()

        const analyzerBtn = page.getByRole('button', { name: /submit Report/i })
        await expect(analyzerBtn).toBeVisible()
        await analyzerBtn.click();

        await expect(page.getByRole('heading', { name: /submit disaster report/i })).toBeVisible()

        const disasterType = page.getByRole('combobox', { name: /disaster Type/i });
        await expect(disasterType).toBeVisible();
        await disasterType.click()
        await page.getByRole('option', { name: /flood/i }).click()

        const description = page.getByLabel(/Description/i);
        await expect(description).toBeVisible()

        await description.fill("Water levels have risen above 3 feet, submerging residential streets. Multiple families have been evacuated by local rescue teams.")

        const Location = page.getByLabel(/location/i)
        await expect(Location).toBeVisible();

        await Location.fill('Katraj')
        await page.getByRole('button', { name: /Katraj Pune, Maharashtra/i }).click()

        const submitBtn = page.getByRole('button', { name: /submit/i })
        await expect(submitBtn).toBeVisible()

        const cancelBtn = page.getByRole('button', { name: /cancel/i })
        await expect(cancelBtn).toBeVisible();

        const resetBtn = page.getByRole('button', { name: /reset/i })
        await expect(resetBtn).toBeVisible();

        await page.getByLabel(/report images/i).setInputFiles({
            name: 'test-img.png',
            mimeType: 'image/png',
            buffer: Buffer.from('mock image content'),
        });

        await expect(page.getByText(/test-img.png/i)).toBeVisible()
        await submitBtn.click();

        // Loading State
        await expect(page.getByText(/submitting.../i)).toBeVisible();

        const reportResponse = await reportPromise;
        expect(reportResponse.status()).toBe(201)

        await expect(page.getByText(/Report Submitted Successfully/i)).toBeVisible();
        await expect(page).toHaveURL(/\/alerts$/);

    });

    // Card Filter Reports: Everyone can filter reports
    test('filters reports by status: Verified', async ({ page }) => {
        await expect(page.getByRole('heading', { name: /^Your Reports$/i })).toBeVisible();

        const fixtureCards = page.locator('[data-slot="card"]').filter({ hasText: `[E2E ${fixtureRunId}]` });
        await expect(fixtureCards).toHaveCount(12);

        const criticalCard = page.getByText('Verified Reports', { exact: true })
        await expect(criticalCard).toBeVisible();

        await criticalCard.click()

        await expect(fixtureCards).toHaveCount(6);
        await expect(fixtureCards.filter({ hasText: /verified/i })).toHaveCount(6);

    });

    test('filters reports by status: Unverified', async ({ page }) => {
        await expect(page.getByRole('heading', { name: /^Your Reports$/i })).toBeVisible();

        const fixtureCards = page.locator('[data-slot="card"]').filter({ hasText: `[E2E ${fixtureRunId}]` });
        await expect(fixtureCards).toHaveCount(12);

        const criticalCard = page.getByText('Unverified Reports', { exact: true })
        await expect(criticalCard).toBeVisible();

        await criticalCard.click()

        await expect(fixtureCards).toHaveCount(6);
        await expect(fixtureCards.filter({ hasText: /rejected/i })).toHaveCount(6);

    });

    test('filters reports by status: UnderInvestigation', async ({ page }) => {
        await expect(page.getByRole('heading', { name: /^Your Reports$/i })).toBeVisible();

        const fixtureCards = page.locator('[data-slot="card"]').filter({ hasText: `[E2E ${fixtureRunId}]` });
        await expect(fixtureCards).toHaveCount(12);

        const criticalCard = page.getByText('Under Investigation', { exact: true })
        await expect(criticalCard).toBeVisible();

        await criticalCard.click()

        await expect(fixtureCards).toHaveCount(0);

    });

    test('returns to all reports after filtering by status', async ({ page }) => {
        const fixtureCards = page.locator('[data-slot="card"]').filter({ hasText: `[E2E ${fixtureRunId}]` });
        await expect(fixtureCards).toHaveCount(12);

        await page.getByText('Verified Reports', { exact: true }).click();
        await expect(fixtureCards).toHaveCount(6);

        await page.getByText('Total Reports', { exact: true }).click();
        await expect(fixtureCards).toHaveCount(12);
    });

    test('shows the empty state to a user with no submitted reports', async ({ browser }) => {
        const emptyUserPage = await browser.newPage();

        try {
            const loginResponsePromise = emptyUserPage.waitForResponse(response =>
                response.url().includes('/api/auth/login')
            );

            await emptyUserPage.goto('/');
            await emptyUserPage.getByLabel(/email/i).fill(emptyUser.email);
            await emptyUserPage.getByLabel('Password', { exact: true }).fill(emptyUser.password);
            await emptyUserPage.getByRole('button', { name: 'Login', exact: true }).click();

            const loginResponse = await loginResponsePromise;
            expect(loginResponse.status()).toBe(200);
            await expect(emptyUserPage).toHaveURL(/\/dashboard$/);

            await emptyUserPage.goto('/reports');
            await expect(emptyUserPage.getByRole('heading', { name: /^Your Reports$/i })).toBeVisible();
            await expect(emptyUserPage.getByRole('heading', { name: 'No Reports Yet' })).toBeVisible();
            await expect(emptyUserPage.getByText(/You haven't submitted any disaster reports yet/i)).toBeVisible();
            await expect(emptyUserPage.locator('[data-slot="card"]').filter({ hasText: `[E2E ${fixtureRunId}]` })).toHaveCount(0);
        } finally {
            await emptyUserPage.close();
        }
    });

    // Delete Reports  (*Only Admin or Owner can delete reports)
    test('Success Delete: Admin can delete a report submitted by another user', async ({ page }) => {
        const description = fixtureReportDescription('flood', 1);
        const reportCard = page.locator('[data-slot="card"]').filter({ hasText: description }).first();
        await expect(reportCard).toBeVisible();

        const deleteBtn = reportCard.getByRole('button', { name: /^Delete$/i });
        await deleteBtn.click();

        const confirmation = page.getByRole('alertdialog');
        await expect(confirmation).toBeVisible();

        const deleteResponsePromise = page.waitForResponse(response =>
            response.url().includes('/api/reports/delete/')
        );
        await confirmation.getByRole('button', { name: /^Delete$/i }).click();

        const deleteResponse = await deleteResponsePromise;
        expect(deleteResponse.status()).toBe(200);
        await expect(page.getByText(/Report Deleted Successfully/i)).toBeVisible();
    });

    test('Warning Message: Deleting warning must be visible clearly before deleting', async ({ page }) => {
        const description = fixtureReportDescription('flood', 5);
        const reportCard = page.locator('[data-slot="card"]').filter({ hasText: description }).first();
        await expect(reportCard).toBeVisible();

        const deleteBtn = reportCard.getByRole('button', { name: /^Delete$/i });
        await deleteBtn.click();

        const confirmation = page.getByRole('alertdialog');
        await expect(confirmation).toBeVisible();

        const warning = confirmation.locator('[aria-label="description"]');
        await expect(warning).toBeVisible();
        await expect(warning).toContainText('This action cannot be undone. Deleting this REPORT will permanently remove the report and all of its related assets, including uploaded images and associated alert.')

        const deleteResponsePromise = page.waitForResponse(response =>
            response.url().includes('/api/reports/delete/')
        );
        await confirmation.getByRole('button', { name: /^Delete$/i }).click();

        const deleteResponse = await deleteResponsePromise;
        expect(deleteResponse.status()).toBe(200);
        await expect(page.getByText(/Report Deleted Successfully/i)).toBeVisible();
    });

    test('Loading State: Loading state must occurs to improve UI performance', async ({ page }) => {
        const description = fixtureReportDescription('flood', 9);
        const reportCard = page.locator('[data-slot="card"]').filter({ hasText: description }).first();
        await expect(reportCard).toBeVisible();

        const deleteBtn = reportCard.getByRole('button', { name: /^Delete$/i });
        await deleteBtn.click();

        const confirmation = page.getByRole('alertdialog');
        await expect(confirmation).toBeVisible();

        const warning = confirmation.locator('[aria-label="description"]');
        await expect(warning).toBeVisible();
        await expect(warning).toContainText('This action cannot be undone. Deleting this REPORT will permanently remove the report and all of its related assets, including uploaded images and associated alert.')

        const deleteResponsePromise = page.waitForResponse(response =>
            response.url().includes('/api/reports/delete/')
        );

        await confirmation.getByRole('button', { name: /^Delete$/i }).click();
        await expect(confirmation.getByRole('button', { name: /Deleting.../i })).toBeVisible();

        const deleteResponse = await deleteResponsePromise;
        expect(deleteResponse.status()).toBe(200);
        await expect(page.getByText(/Report Deleted Successfully/i)).toBeVisible();
    });

    test('Cancel Delete: Press Cancel Button of Delete Dialog', async ({ page }) => {
        const description = fixtureReportDescription('earthquake', 2);
        const reportCard = page.locator('[data-slot="card"]').filter({ hasText: description }).first();
        await expect(reportCard).toBeVisible();

        const deleteBtn = reportCard.getByRole('button', { name: /^Delete$/i });
        await deleteBtn.click();

        const confirmation = page.getByRole('alertdialog');
        await expect(confirmation).toBeVisible();

        const warning = confirmation.locator('[aria-label="description"]');
        await expect(warning).toBeVisible();
        await expect(warning).toContainText('This action cannot be undone. Deleting this REPORT will permanently remove the report and all of its related assets, including uploaded images and associated alert.')

        await confirmation.getByRole('button', { name: /^Cancel$/i }).click();
        await expect(confirmation.getByRole('button', { name: /Deleting.../i })).not.toBeVisible();
        await expect(confirmation).not.toBeVisible();
        await expect(reportCard).toBeVisible();
    });

    test('One Request: While deleting only 1 request must be sent to API on multiple clicks', async ({ page }) => {
        let deleteRequest = 0;

        page.on('request', request => {
            if (request.method() === 'DELETE' && request.url().includes('/api/reports/delete/')) deleteRequest++;
        });

        const description = fixtureReportDescription('earthquake', 6);
        const reportCard = page.locator('[data-slot="card"]').filter({ hasText: description }).first();
        await expect(reportCard).toBeVisible();

        const deleteBtn = reportCard.getByRole('button', { name: /^Delete$/i });
        await deleteBtn.click();

        const confirmation = page.getByRole('alertdialog');
        await expect(confirmation).toBeVisible();

        const deleteResponsePromise = page.waitForResponse(response =>
            response.url().includes('/api/reports/delete/')
        );
        await confirmation.getByRole('button', { name: /^Delete$/i }).dblclick();

        const deleteResponse = await deleteResponsePromise;
        expect(deleteResponse.status()).toBe(200);
        await expect(page.getByText(/Report Deleted Successfully/i)).toBeVisible();
        expect(deleteRequest).toBe(1);

    });

    test("None Request: Click on Cancel won't sent request to API", async ({ page }) => {
        let deleteRequest = 0;

        page.on('request', request => {
            if (request.method() === 'DELETE' && request.url().includes('/api/reports/delete/')) deleteRequest++;
        });

        const description = fixtureReportDescription('earthquake', 10);
        const reportCard = page.locator('[data-slot="card"]').filter({ hasText: description }).first();
        await expect(reportCard).toBeVisible();

        const deleteBtn = reportCard.getByRole('button', { name: /^Delete$/i });
        await deleteBtn.click();

        const confirmation = page.getByRole('alertdialog');
        await expect(confirmation).toBeVisible();

        await confirmation.getByRole('button', { name: /^Cancel$/i }).click();
        await expect(confirmation).not.toBeVisible();

        await expect(page.getByText(/Report Deleted Successfully/i)).not.toBeVisible();
        expect(deleteRequest).toBe(0);

    });

    test('deleted report stays absent after reloading the reports page', async ({ page }) => {
        const description = fixtureReportDescription('landslide', 3);
        const reportCard = page.locator('[data-slot="card"]').filter({ hasText: description });
        await expect(reportCard).toBeVisible();
        await reportCard.getByRole('button', { name: /^Delete$/i }).click();

        const confirmation = page.getByRole('alertdialog');
        await expect(confirmation).toBeVisible();

        const deleteResponsePromise = page.waitForResponse(response =>
            response.url().includes('/api/reports/delete/')
        );
        await confirmation.getByRole('button', { name: /^Delete$/i }).click();
        expect((await deleteResponsePromise).status()).toBe(200);
        await expect(page.getByText(/Report Deleted Successfully/i)).toBeVisible();

        await page.reload();
        await expect(page.getByRole('heading', { name: /^Your Reports$/i })).toBeVisible();
        await expect(reportCard).toHaveCount(0);
    });

    test('deleting a report removes its linked alert for a fresh admin session', async ({ page, browser }) => {
        const description = fixtureReportDescription('wildfire', 4);
        const alertTitle = `Wildfire warning [E2E ${fixtureRunId}]`;
        const reportCard = page.locator('[data-slot="card"]').filter({ hasText: description });
        await expect(reportCard).toBeVisible();
        await reportCard.getByRole('button', { name: /^Delete$/i }).click();

        const confirmation = page.getByRole('alertdialog');
        await expect(confirmation).toBeVisible();

        const deleteResponsePromise = page.waitForResponse(response =>
            response.url().includes('/api/reports/delete/')
        );
        await confirmation.getByRole('button', { name: /^Delete$/i }).click();
        expect((await deleteResponsePromise).status()).toBe(200);

        const observerPage = await browser.newPage();
        try {
            const loginResponsePromise = observerPage.waitForResponse(response =>
                response.url().includes('/api/auth/login')
            );

            await observerPage.goto('/');
            await observerPage.getByLabel(/email/i).fill(testUser.email);
            await observerPage.getByLabel('Password', { exact: true }).fill(testUser.password);
            await observerPage.getByRole('button', { name: 'Login', exact: true }).click();

            expect((await loginResponsePromise).status()).toBe(200);
            await expect(observerPage).toHaveURL(/\/dashboard$/);
            await observerPage.goto('/alerts');

            await expect(observerPage.getByRole('heading', { name: /^Alerts$/i })).toBeVisible();
            await expect(observerPage.getByRole('heading', { name: alertTitle, exact: true })).toHaveCount(0);
        } finally {
            await observerPage.close();
        }
    });

    test('Escape cancels report deletion and restores focus to its delete button', async ({ page }) => {
        let deleteRequests = 0;
        page.on('request', request => {
            if (request.method() === 'DELETE' && request.url().includes('/api/reports/delete/')) {
                deleteRequests++;
            }
        });

        const description = fixtureReportDescription('landslide', 7);
        const reportCard = page.locator('[data-slot="card"]').filter({ hasText: description });
        const deleteButton = reportCard.getByRole('button', { name: /^Delete$/i });
        await expect(reportCard).toBeVisible();
        await deleteButton.click();

        const confirmation = page.getByRole('alertdialog');
        await expect(confirmation).toBeVisible();
        await page.keyboard.press('Escape');

        await expect(confirmation).not.toBeVisible();
        await expect(deleteButton).toBeFocused();
        await expect(reportCard).toBeVisible();
        expect(deleteRequests).toBe(0);
    });

});

