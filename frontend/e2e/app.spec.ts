import { test, expect } from '@playwright/test'

test.describe('English Tutor App', () => {
  test.beforeEach(async ({ page }) => {
    // Mock the topics API
    await page.route('**/api/topics', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          topics: [
            { id: 'greeting', name: 'Greetings', description: 'Learn to say hello and introduce yourself' },
            { id: 'colors', name: 'Colors', description: 'Learn color names' },
            { id: 'animals', name: 'Animals', description: 'Talk about animals and pets' },
          ],
          difficulties: [
            { id: 'beginner', name: 'Beginner', description: 'For complete beginners' },
            { id: 'elementary', name: 'Elementary', description: 'Basic English speakers' },
          ],
        }),
      })
    })
  })

  test('displays the app header', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('English Tutor')
  })

  test('shows topic dropdown with options', async ({ page }) => {
    await page.goto('/')
    const dropdown = page.getByLabel('Choose a topic')
    await expect(dropdown).toBeVisible()

    // Check topics are loaded by verifying option exists
    await expect(dropdown.locator('option', { hasText: 'Greetings' })).toBeAttached()
    await expect(dropdown.locator('option', { hasText: 'Colors' })).toBeAttached()
  })

  test('shows start conversation button', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('button', { name: /start conversation/i })).toBeVisible()
  })

  test('shows not connected status initially', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByText(/not connected/i)).toBeVisible()
  })

  test('can select different topics', async ({ page }) => {
    await page.goto('/')
    const dropdown = page.getByLabel('Choose a topic')

    await dropdown.selectOption('colors')
    await expect(dropdown).toHaveValue('colors')

    await dropdown.selectOption('animals')
    await expect(dropdown).toHaveValue('animals')
  })

  test('shows connecting state when starting conversation', async ({ page }) => {
    // Mock session create to delay response
    await page.route('**/api/session/create', async (route) => {
      await new Promise((r) => setTimeout(r, 100))
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ephemeral_key: 'test-key',
          session_config: { instructions: 'test' },
        }),
      })
    })

    await page.goto('/')
    const button = page.getByRole('button', { name: /start conversation/i })
    await button.click()

    // Should show connecting state
    await expect(page.getByText(/connecting/i)).toBeVisible()
  })
})
