import { test, expect } from '@playwright/test'

test.describe('Florang App - Authentication Pages', () => {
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

  test('redirects to login page when not authenticated', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/login/)
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Welcome to Florang')
  })

  test('shows login form with email and password fields', async ({ page }) => {
    await page.goto('/login')
    await expect(page.getByLabel('Email')).toBeVisible()
    await expect(page.getByLabel('Password')).toBeVisible()
    await expect(page.getByRole('button', { name: /sign in/i })).toBeVisible()
  })

  test('shows Google sign in button on login page', async ({ page }) => {
    await page.goto('/login')
    await expect(page.getByRole('button', { name: /continue with google/i })).toBeVisible()
  })

  test('has link to sign up from login page', async ({ page }) => {
    await page.goto('/login')
    const signUpLink = page.getByRole('link', { name: /sign up/i })
    await expect(signUpLink).toBeVisible()
    await signUpLink.click()
    await expect(page).toHaveURL(/\/signup/)
  })

  test('shows signup form with confirm password field', async ({ page }) => {
    await page.goto('/signup')
    await expect(page.getByLabel('Email')).toBeVisible()
    await expect(page.getByLabel('Password', { exact: true })).toBeVisible()
    await expect(page.getByLabel('Confirm Password')).toBeVisible()
    await expect(page.getByRole('button', { name: /create account/i })).toBeVisible()
  })

  test('has link to login from signup page', async ({ page }) => {
    await page.goto('/signup')
    const signInLink = page.getByRole('link', { name: /sign in/i })
    await expect(signInLink).toBeVisible()
    await signInLink.click()
    await expect(page).toHaveURL(/\/login/)
  })

  test('shows Google signup button on signup page', async ({ page }) => {
    await page.goto('/signup')
    await expect(page.getByRole('button', { name: /continue with google/i })).toBeVisible()
  })

  test('signup page shows branding', async ({ page }) => {
    await page.goto('/signup')
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Join Florang')
  })
})
