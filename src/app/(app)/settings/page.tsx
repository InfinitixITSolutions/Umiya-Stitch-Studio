import type { Metadata } from 'next'
import { Suspense, type ReactNode } from 'react'
import { BrandHeader } from '@/components/page-header'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { getShopSettings, listSettingsGarments } from '@/server/settings'
import { getDb } from '@/server/db'
import { listTailors } from '@/server/tailors'
import { BackupLine } from './backup-line'
import { DownloadExcel } from './download-excel'
import { GarmentList } from './garment-list'
import { LogOut } from './log-out'
import { OrderFlowPicker } from './order-flow-picker'
import { ShopDetails } from './shop-details'
import { ShopLogo } from './shop-logo'
import { PricingSwitch } from './pricing-switch'
import { SlipPaperPicker } from './slip-paper-picker'
import { SlipStart } from './slip-start'
import { SlipToggles } from './slip-toggles'
import { TailorList } from './tailor-list'

export const metadata: Metadata = { title: 'Settings · Umiya Cutpiece' }

/** The shop's details, slip numbers, garments and their measurements, tailors, the slip buttons, backup (with an Excel download), and Log out. */
export default function SettingsPage() {
  return (
    <>
      <BrandHeader />
      <main className="flex flex-col gap-6 px-4 pb-24">
        <h1 className="px-1 text-2xl font-semibold">Settings</h1>
        {/* Settings are read as the signed-in user, so they stream in after the page shell. */}
        <Suspense fallback={<SettingsSkeleton />}>
          <Settings />
        </Suspense>
      </main>
    </>
  )
}

async function Settings() {
  const db = await getDb()
  const [shop, garments, tailors] = await Promise.all([getShopSettings(db), listSettingsGarments(db), listTailors(db)])

  return (
    <>
      <Section label="Shop">
        <ShopDetails name={shop.name} address={shop.address} phone={shop.phone} />
        <ShopLogo logo={shop.logo} />
      </Section>
      <Section label="Slip numbers">
        <SlipStart nextSlipNo={shop.nextSlipNo} />
      </Section>
      <Section label="Garments" hint="Measuring and booking show them in this order.">
        <GarmentList garments={garments} />
      </Section>
      <Section label="Tailors" hint="Pick one when you book an order. It is kept in the system, not printed on the slip.">
        <TailorList tailors={tailors} />
      </Section>
      <Section label="Booking orders">
        <OrderFlowPicker flow={shop.orderFlow} />
      </Section>
      <Section label="Pricing">
        <PricingSwitch pricing={shop.pricing} />
      </Section>
      <Section label="Slip print & share">
        <SlipToggles printEnabled={shop.printEnabled} shareEnabled={shop.shareEnabled} />
        <SlipPaperPicker paper={shop.paper} textSize={shop.textSize} />
      </Section>
      <Section label="Backup" hint="Download every order as one Excel sheet any time, with customers, payments and measurements.">
        <BackupLine last={shop.lastBackup} lastGood={shop.lastGoodBackup} now={new Date()} />
        <DownloadExcel />
      </Section>
      <LogOut />
    </>
  )
}

function Section({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <section aria-label={label} className="grid gap-2">
      <div className="px-1">
        <h2 className="text-base font-semibold">{label}</h2>
        {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

function SettingsSkeleton() {
  return (
    <div aria-hidden className="grid gap-6">
      {['h-24', 'h-20', 'h-72', 'h-36', 'h-36'].map((height) => (
        <div key={height} className="grid gap-2">
          <Skeleton className="h-5 w-32" />
          <Skeleton className={cn('w-full rounded-xl', height)} />
        </div>
      ))}
    </div>
  )
}
