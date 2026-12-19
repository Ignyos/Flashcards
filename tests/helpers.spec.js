// @ts-check
const { test, expect } = require('./fixtures')

test.beforeEach(async ({ harness }) => {
   await harness.goto('/tests/harness.html')
})

test.describe('newId', () => {
   test('produces alphanumeric ids of the requested length', async ({ harness }) => {
      const ids = await harness.evaluate(() => [newId(), newId(6), newId(12), newId(1)])
      expect(ids[0]).toMatch(/^[A-Za-z0-9]{6}$/)
      expect(ids[1]).toMatch(/^[A-Za-z0-9]{6}$/)
      expect(ids[2]).toMatch(/^[A-Za-z0-9]{12}$/)
      expect(ids[3]).toMatch(/^[A-Za-z0-9]$/)
   })

   test('does not repeat across many calls', async ({ harness }) => {
      const unique = await harness.evaluate(() => new Set(Array.from({ length: 500 }, () => newId(6))).size)
      expect(unique).toBe(500)
   })
})

test.describe('getRandomNElements', () => {
   test('returns n distinct elements drawn from the array', async ({ harness }) => {
      const result = await harness.evaluate(() => {
         const source = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
         const picked = getRandomNElements(source, 4)
         return {
            length: picked.length,
            distinct: new Set(picked).size,
            allFromSource: picked.every(x => source.includes(x)),
            sourceUntouched: source.join(',') === '1,2,3,4,5,6,7,8,9,10'
         }
      })
      expect(result).toEqual({ length: 4, distinct: 4, allFromSource: true, sourceUntouched: true })
   })

   test('caps n at the array length and returns every element', async ({ harness }) => {
      const picked = await harness.evaluate(() => getRandomNElements(['a', 'b', 'c'], 10))
      expect(picked.sort()).toEqual(['a', 'b', 'c'])
   })

   test('returns an empty array when n is zero', async ({ harness }) => {
      const picked = await harness.evaluate(() => getRandomNElements([1, 2, 3], 0))
      expect(picked).toEqual([])
   })
})
