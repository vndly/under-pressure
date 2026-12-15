import {describe, it, expect} from 'vitest'
import {CHART_MARGIN, chartAspect} from '@/components/displays/paper_chart_aspect'
import {catalogMap} from '@/game/map_catalog'

describe('paper_chart_aspect', () => {
  describe('chartAspect', () => {
    it('should give the sheet\'s width over its height, the paper round the section included', () => {
      const map = catalogMap('kestrel')

      expect(chartAspect(map)).toBeCloseTo((2000 + CHART_MARGIN * 2) / (575 + CHART_MARGIN * 2))
    })
  })
})
