/**
 * Auth helper for e2e tests
 */
import { Page } from '@playwright/test'

export async function loginAsTestUser(page: Page) {
  // Navigate to login page
  await page.goto('/login')

  // Fill in login form with test credentials
  await page.getByLabel('Email').fill('test-playwright@example.com')
  await page.getByLabel('Password').fill('test123456')

  // Click sign in button
  await page.getByRole('button', { name: /sign in/i }).click()

  // Wait for redirect to home page (authenticated)
  await page.waitForURL('/')

  // Wait for user to be visible in navbar
  await page.getByText('test-playwright@example.com').waitFor({ state: 'visible' })
}
