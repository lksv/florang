import { test, expect } from '@playwright/test'
import { loginAsTestUser } from './helpers/auth'

test.describe('Topics Page - Custom Topics Management', () => {
  test.beforeEach(async ({ page }) => {
    // Login before each test
    await loginAsTestUser(page)
  })

  test('displays topics page with global topics', async ({ page }) => {
    // Navigate to topics page
    await page.goto('/topics')

    // Wait for loading to finish
    await page.waitForSelector('text=Loading...', { state: 'hidden', timeout: 10000 }).catch(() => {})

    // Check page header
    await expect(page.getByRole('heading', { name: 'Conversation Topics', level: 1 })).toBeVisible()

    // Check that global topics are present
    await expect(page.getByText('Greetings')).toBeVisible()
    await expect(page.getByText('Colors')).toBeVisible()

    // Check that Create Custom Topic button exists
    await expect(page.getByRole('button', { name: /create custom topic/i })).toBeVisible()
  })

  test('can open create topic modal', async ({ page }) => {
    await page.goto('/topics')

    // Wait for page to load
    await page.waitForSelector('text=Loading...', { state: 'hidden', timeout: 10000 }).catch(() => {})

    // Click Create Custom Topic button
    await page.getByRole('button', { name: /create custom topic/i }).click()

    // Modal should appear
    await expect(page.getByRole('heading', { name: 'Create Custom Topic', level: 2 })).toBeVisible()

    // Check form fields are present (note: labels include asterisks for required fields)
    await expect(page.getByLabel(/name/i)).toBeVisible()
    await expect(page.getByLabel(/description/i)).toBeVisible()
    await expect(page.getByLabel(/practice phrases/i)).toBeVisible()
  })

  test('can cancel topic creation', async ({ page }) => {
    await page.goto('/topics')

    // Open create modal
    await page.getByRole('button', { name: /create custom topic/i }).click()

    // Click cancel
    await page.getByRole('button', { name: /cancel/i }).click()

    // Modal should be closed
    await expect(page.getByRole('heading', { name: /create custom topic/i })).not.toBeVisible()
  })

  test('can navigate back to home', async ({ page }) => {
    await page.goto('/topics')

    // Click back button
    await page.getByText('← Back').click()

    // Should navigate to home
    await expect(page).toHaveURL('/')
  })
})
