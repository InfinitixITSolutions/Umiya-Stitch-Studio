import { backupFileNames, pickFilesToDelete } from '@/server/backup/prune'

it('keeps the newest 12 backup dates', () => {
  const names = Array.from({ length: 14 }, (_, i) => `2026-0${1 + Math.floor(i / 9)}-${String((i % 9) + 10)}`).flatMap(
    (d) => [`umiya-backup-${d}.json`, `umiya-backup-${d}.xlsx`],
  )
  const del = pickFilesToDelete(names, 12)
  expect(del).toHaveLength(4)
  expect(del.every((n) => n.includes('2026-01-10') || n.includes('2026-01-11'))).toBe(true)
})

it('ignores files that are not backups', () => {
  const names = [
    'notes.txt',
    'umiya-backup-2026-01-10.json',
    'umiya-backup-2026-01-10.pdf',
    'Copy of umiya-backup-2025-01-01.json',
    'umiya-backup-2025-01-01.json.bak',
  ]
  expect(pickFilesToDelete(names, 0)).toEqual(['umiya-backup-2026-01-10.json'])
})

it('keeps every backup while there are no more dates than it keeps', () => {
  const names = ['umiya-backup-2026-12-07.json', 'umiya-backup-2026-12-07.xlsx', 'umiya-backup-2026-11-30.json']
  expect(pickFilesToDelete(names, 12)).toEqual([])
})

it('names the files after the shop date', () => {
  expect(backupFileNames('2026-12-07')).toEqual({ json: 'umiya-backup-2026-12-07.json', xlsx: 'umiya-backup-2026-12-07.xlsx' })
})
