import React, { Suspense, lazy } from 'react'
import type { GetawayChaseProps } from './GetawayChase'

/**
 * Loads the chase (and Three.js with it) only when it is first shown, so the
 * main bundle does not carry a 3D engine most turns never use.
 */
const GetawayChase = lazy(() => import('./GetawayChase'))

export type { GetawayChaseProps }

export default function GetawayChaseLazy(props: GetawayChaseProps) {
  return (
    <Suspense
      fallback={
        <div className="fixed inset-0 z-[60] bg-[#3a2433] flex items-center justify-center">
          <p className="text-amber-200 uppercase tracking-widest text-sm">Starting the engine…</p>
        </div>
      }
    >
      <GetawayChase {...props} />
    </Suspense>
  )
}
