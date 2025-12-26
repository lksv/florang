import { test, expect } from '@playwright/test'
import { loginAsTestUser } from './helpers/auth'

test.describe('Settings Page - Student Profile', () => {
  test.beforeEach(async ({ page }) => {
    // Login before each test
    await loginAsTestUser(page)
  })

  test('loads and displays student profile', async ({ page }) => {
    // Navigate to settings page
    await page.goto('/settings')

    // Wait for loading to finish
    await page.waitForSelector('text=Loading profile...', { state: 'hidden', timeout: 10000 })

    // Check that page loaded with Settings heading
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible()

    // Check that Student Profile section heading is visible
    await expect(page.getByRole('heading', { name: 'Student Profile', level: 2 })).toBeVisible()

    // Check that profile form elements are present
    await expect(page.getByLabel('English Level')).toBeVisible()
    await expect(page.getByText('Age Group')).toBeVisible()

    // Check that Save Profile button exists
    await expect(page.getByRole('button', { name: /save profile/i })).toBeVisible()
  })

  test('can update English level', async ({ page }) => {
    await page.goto('/settings')

    // Change level
    await page.getByLabel('English Level').selectOption('intermediate')

    // Save profile
    await page.getByRole('button', { name: /save profile/i }).click()

    // Check for success message
    await expect(page.getByText(/profile saved successfully/i)).toBeVisible({ timeout: 10000 })
  })

  test('can add interest', async ({ page }) => {
    await page.goto('/settings')

    // Add new interest
    const interestInput = page.getByPlaceholder(/dragons, cars, music/i)
    await interestInput.fill('testing')
    await page.getByRole('button', { name: 'Add' }).click()

    // Check new interest appears
    await expect(page.getByText('testing')).toBeVisible()
  })

  test('can navigate back to home', async ({ page }) => {
    await page.goto('/settings')

    // Click back button
    await page.getByText('← Back').click()

    // Should navigate to home
    await expect(page).toHaveURL('/')
  })
})
