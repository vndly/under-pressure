/**
 * The paper chart's sheet: the paper round a map's section, and the shape it gives the sheet.
 */
import type {MissionMap} from '@/game/mission_map'

/** Metres of paper round the section, for the neat line and the depths */
export const CHART_MARGIN = 55

/**
 * A map's chart sheet, its width over its height, the paper round the section included.
 * @param map The map.
 */
export function chartAspect(map: MissionMap): number {
  return (map.width + CHART_MARGIN * 2) / (map.height + CHART_MARGIN * 2)
}
