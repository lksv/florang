/**
 * Auth setup for e2e tests
 * Logs in with test account and saves auth state
 */
import { test as setup, expect } from '@playwright/test'

const authFile = '.auth/user.json'

setup('authenticate', async ({ page }) => {
  // Navigate to login page
  await page.goto('/login')

  // Fill in login form with test credentials
  await page.getByLabel('Email').fill('test-playwright@example.com')
  await page.getByLabel('Password').fill('test123456')

  // Click sign in button
  await page.getByRole('button', { name: /sign in/i }).click()

  // Wait for redirect to home page (authenticated)
  await page.waitForURL('/')

  // Wait for user to be logged in (check for email in navbar)
  await expect(page.getByText('test-playwright@example.com')).toBeVisible()

  // Give Firebase time to persist auth data
  await page.waitForTimeout(1000)

  // Save storage state (includes cookies, localStorage, sessionStorage)
  await page.context().storageState({ path: authFile })

  // Debug: log what was saved
  const storage = await page.context().storageState()
  console.log('Saved origins count:', storage.origins.length)
  console.log('Saved cookies count:', storage.cookies.length)
})
