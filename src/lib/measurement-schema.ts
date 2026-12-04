import { z } from 'zod'
import { MAX_MEASURE } from './measure'

/** One stored measurement: a number in shop notation, a text, or a choice. */
export const storedValueSchema = z.union([
  z.object({ v: z.number().gt(0).lt(MAX_MEASURE), loose: z.boolean() }).strict(),
  z.object({ t: z.string().trim().min(1).max(200) }).strict(),
  z.object({ c: z.string().trim().min(1).max(80) }).strict(),
])

/** A measurement set: field id → stored value. */
export const measurementValuesSchema = z.record(z.guid(), storedValueSchema)
