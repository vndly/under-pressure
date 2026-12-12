/**
 * The second mission's seabed, drawn by hand. 80 × 23 cells of 25 m: 2 km across and 575 m deep.
 *
 * Open water near the surface still crosses it, over a hollow massif guarded by mines, but the riches lie inside the
 * massif's caves: methane on its top and on the western shelf, nickel on the floor of a gallery under a roof that
 * hides two hanging rocks the chart doesn't show, cobalt in a chamber reached down a shaft from the gallery's end, and
 * gold in a pit below the depth limit, reached down a second shaft, with platinum in a crack in its floor. More
 * gold lies in a basin below the depth limit at the foot of the east shaft, which a low tunnel from the cobalt
 * chamber joins above the limit, so no way between the caves runs below it. The dock lies in a sea cave under the
 * east cliff, so the last stretch runs beneath its overhang.
 */
import type {MapLayout} from '@/game/mission_map'

export const PETREL_GROTTO: MapLayout = {
  name: 'Petrel grotto',
  cellSize: 25,
  rows: [
    '......................................................................##########',
    '......................................................................##########',
    '..........................*.......................*...................##########',
    '......................................*...............................##########',
    '..............................m.............m.........................##########',
    '....................####################################..............##########',
    '..................########################################................######',
    '.............*..##########################################................######',
    '.A..............##.........%......%.......#################........*......BBBB..',
    '.....m..m.m...............................#################...............BBBB..',
    '############.......n...n.....n...n...n....#################.*.............BBBB..',
    '#############...#######################...#################...........##########',
    '##############..#######################...#################...........##########',
    '##############################.............*...############...........##########',
    '############################....................................*.....##########',
    '##########################.........................########...........##########',
    '##########################...c....c......c...c..c..########...........##########',
    '##############################...##########################..*........##########',
    '########################.............######################...........##########',
    '######################...............######################...g...g...##########',
    '######################..g...g........###########################################',
    '################################.p.p############################################',
    '################################################################################',
  ],
  zones: [
    {
      label: 'Methane shelf',
      resource: 'methane',
      column: 4,
      row: 8,
      columns: 8,
      rows: 2,
    },
    {
      label: 'Methane cap',
      resource: 'methane',
      column: 29,
      row: 3,
      columns: 17,
      rows: 2,
    },
    {
      label: 'Nickel gallery',
      resource: 'nickel',
      column: 18,
      row: 9,
      columns: 24,
      rows: 2,
    },
    {
      label: 'Cobalt chamber',
      resource: 'cobalt',
      column: 27,
      row: 15,
      columns: 23,
      rows: 2,
    },
    {
      label: 'Gold sump',
      resource: 'gold',
      column: 22,
      row: 19,
      columns: 9,
      rows: 2,
    },
    {
      label: 'Gold basin',
      resource: 'gold',
      column: 60,
      row: 18,
      columns: 8,
      rows: 2,
    },
    {
      label: 'Platinum crack',
      resource: 'platinum',
      column: 32,
      row: 20,
      columns: 5,
      rows: 2,
    },
  ],
}
