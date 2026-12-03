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

    test('Failed: Image Analyzer Workflow and response', async ({ page }) => {
        await expect(page).toHaveURL(/\/dashboard$/)
        await expect(page.getByRole('heading', { name: /Dashboard/i })).toBeVisible()

        const analyzerBtn = page.getByRole('button', { name: /Image Analyzer/i })
        await expect(analyzerBtn).toBeVisible()
        await analyzerBtn.click();

        await expect(page.getByText(/Advanced Image Analysis/i)).toBeVisible()

        const imgUpload = page.getByRole('button', { name: /choose image/i })
        await expect(imgUpload).toBeVisible()
        await page.getByLabel('Image to analyze').setInputFiles({
            name: 'test-img.png',
            mimeType: 'image/png',
            buffer: Buffer.from('mock image content'),
        })

        await expect(page.getByRole('img', { name: 'Preview' })).toBeVisible()

        await page.route('**/api/ai/analyze-image', route => route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
                analysis: {
                    isDisaster: false,
                    description: 'No disaster indicators detected.',
                    confidence: 0.95,
                },
            }),
        }));

        const analyzeButton = page.getByRole('button', { name: /Analyze Image/i })
        await expect(analyzeButton).toBeVisible()
        const analysisResponsePromise = page.waitForResponse(response =>
            response.url().includes('/api/ai/analyze-image')
        )
        await analyzeButton.click()

        const analysisResponse = await analysisResponsePromise
        expect(analysisResponse.status()).toBe(200)
        await expect(page.getByText('AI Analysis Results')).toBeVisible()
        await expect(page.getByText('No Disaster Detected')).toBeVisible()
        await expect(page.getByText('No disaster indicators detected.')).toBeVisible()
    });

    test('Success: Image Analyzer Workflow and response', async ({ page }) => {
        await expect(page).toHaveURL(/\/dashboard$/)
        await expect(page.getByRole('heading', { name: /Dashboard/i })).toBeVisible()

        const analyzerBtn = page.getByRole('button', { name: /Image Analyzer/i })
        await expect(analyzerBtn).toBeVisible()
        await analyzerBtn.click();

        await expect(page.getByText(/Advanced Image Analysis/i)).toBeVisible()

        const imgUpload = page.getByRole('button', { name: /choose image/i })
        await expect(imgUpload).toBeVisible()
        await page.getByLabel('Image to analyze').setInputFiles({
            name: 'test-img.png',
            mimeType: 'image/png',
            buffer: Buffer.from('mock image content'),
        })

        await expect(page.getByRole('img', { name: 'Preview' })).toBeVisible()

        await page.route('**/api/ai/analyze-image', route => route.fulfill({
            status: 200,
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
        }));

        const analyzeButton = page.getByRole('button', { name: /Analyze Image/i })
        await expect(analyzeButton).toBeVisible()
        const analysisResponsePromise = page.waitForResponse(response =>
            response.url().includes('/api/ai/analyze-image')
        )
        await analyzeButton.click()

        const analysisResponse = await analysisResponsePromise
        expect(analysisResponse.status()).toBe(200)
        await expect(page.getByRole('heading', { name: /AI Analysis Results/i })).toBeVisible()
        await expect(page.getByText('Potential Disaster Detected', { exact: true })).toBeVisible()
        await expect(page.getByText('high', { exact: true })).toBeVisible()
        await expect(page.getByText('Disaster Type', { exact: true })).toBeVisible()
        await expect(page.getByText('flood', { exact: true })).toBeVisible()
    });

    test('AI Failure: Image Analyzer Workflow and response', async ({ page }) => {
        await expect(page).toHaveURL(/\/dashboard$/)
        await expect(page.getByRole('heading', { name: /Dashboard/i })).toBeVisible()

        const analyzerBtn = page.getByRole('button', { name: /Image Analyzer/i })
        await expect(analyzerBtn).toBeVisible()
        await analyzerBtn.click();

        await expect(page.getByText(/Advanced Image Analysis/i)).toBeVisible()

        const imgUpload = page.getByRole('button', { name: /choose image/i })
        await expect(imgUpload).toBeVisible()
        await page.getByLabel('Image to analyze').setInputFiles({
            name: 'test-img.png',
            mimeType: 'image/png',
            buffer: Buffer.from('mock image content'),
        })

        await expect(page.getByRole('img', { name: 'Preview' })).toBeVisible()

        await page.route('**/api/ai/analyze-image', route => route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: JSON.stringify({
                message: 'AI analysis is temporarily unavailable. Please try again in a minute.',
            }),
        }));

        const analyzeButton = page.getByRole('button', { name: /Analyze Image/i })
        await expect(analyzeButton).toBeVisible()
        const analysisResponsePromise = page.waitForResponse(response =>
            response.url().includes('/api/ai/analyze-image')
        )
        await analyzeButton.click()

        const analysisResponse = await analysisResponsePromise
        expect(analysisResponse.status()).toBe(503)
        await expect(page.getByText(/AI analysis is temporarily unavailable. Please try again in a minute./i)).toBeVisible()
        await expect(page.getByRole('button', { name: /Analyze Image/i })).toBeVisible()
        await expect(page.getByText(/AI Analysis Results/i)).toHaveCount(0)
    });

    test('Server Failure: Image Analyzer Workflow and response', async ({ page }) => {
        await expect(page).toHaveURL(/\/dashboard$/)
        await expect(page.getByRole('heading', { name: /Dashboard/i })).toBeVisible()

        const analyzerBtn = page.getByRole('button', { name: /Image Analyzer/i })
        await expect(analyzerBtn).toBeVisible()
        await analyzerBtn.click();

        await expect(page.getByText(/Advanced Image Analysis/i)).toBeVisible()

        const imgUpload = page.getByRole('button', { name: /choose image/i })
        await expect(imgUpload).toBeVisible()
        await page.getByLabel('Image to analyze').setInputFiles({
            name: 'test-img.png',
            mimeType: 'image/png',
            buffer: Buffer.from('mock image content'),
        })

        await expect(page.getByRole('img', { name: 'Preview' })).toBeVisible()

        await page.route('**/api/ai/analyze-image', route => route.fulfill({
            status: 500,
            contentType: 'application/json',
            body: JSON.stringify({
                message: 'Server Failed to Proceed. Try Again!',
            }),
        }));

        const analyzeButton = page.getByRole('button', { name: /Analyze Image/i })
        await expect(analyzeButton).toBeVisible()
        const analysisResponsePromise = page.waitForResponse(response =>
            response.url().includes('/api/ai/analyze-image')
        )
        await analyzeButton.click()

        const analysisResponse = await analysisResponsePromise
        expect(analysisResponse.status()).toBe(500)
        await expect(page.getByText(/Server Failed to Proceed. Try Again!/i)).toBeVisible()
        await expect(page.getByRole('button', { name: /Analyze Image/i })).toBeVisible()
        await expect(page.getByText(/AI Analysis Results/i)).toHaveCount(0)
    });


    test('Accessibility: Report Dialog Interactive and accessible fields', async ({ page }) => {
        await expect(page).toHaveURL(/\/dashboard$/)
        await expect(page.getByRole('heading', { name: /Dashboard/i })).toBeVisible()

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

        await expect(page).toHaveURL(/\/dashboard$/)
        await expect(page.getByRole('heading', { name: /Dashboard/i })).toBeVisible()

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

        await expect(page).toHaveURL(/\/dashboard$/)
        await expect(page.getByRole('heading', { name: /Dashboard/i })).toBeVisible()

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
        await expect(page).toHaveURL(/\/dashboard$/);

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

        await expect(page).toHaveURL(/\/dashboard$/)
        await expect(page.getByRole('heading', { name: /Dashboard/i })).toBeVisible()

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
        await expect(page).toHaveURL(/\/dashboard$/);

    });

});
