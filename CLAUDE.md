# EOM Observer Form Analyser

A single-file, offline web tool for the EU Election Observation Mission to The
Gambia, 2026. An analyst opens one HTML file, drops in an observer form export
(`.xlsx`), and gets the coverage figures, the ranked findings, the maps, a
PowerPoint deck, a Word report, and per-question tables — without the data ever
leaving their laptop.

`README.md` is the long-form account of *why* the tool behaves as it does, and
is worth reading before changing analysis or chart behaviour. This file is the
working brief: the rules, the commands, and the decisions that are easy to undo
by accident.

## Non-negotiables

1. **Observation data never leaves the machine.** No network calls, no
   telemetry, no server, no CDN at runtime. Everything inlines into one HTML
   file via `vite-plugin-singlefile`. Anything that would need a backend is the
   wrong design for this tool.
2. **No observation data in the repository.** `public/`, `sample/` and `dist/`
   are git-ignored and must stay that way. Real exports live outside the repo.
   If you copy a live file in to test something, delete it afterwards and check
   `git status` before committing.
3. **Never state more than the data supports.** A percentage is of the reports
   that answered; "no reports from an area" and "no problems in an area" are
   different statements and must look different. The deck is read by people who
   will repeat what it says in public.

## Commands

```bash
npm install
npm run dev        # Vite dev server
npm run build      # typecheck, then build dist/index.html (the deliverable)
npm test           # vitest, 411 tests
npm run typecheck  # tsc --noEmit
```

`npm run build` must stay the whole gate: TypeScript is strict with
`noUnusedLocals` and `noUnusedParameters`, so dead parameters fail the build
rather than lingering.

### Test fixtures

Four test files run against real form exports that are not in the repository
(`public/gambia.xlsx`, `sample/Form B sample.xlsx`). They skip themselves when
the file is absent, so a fresh clone runs 369 tests and skips 42. Everything
else is synthetic and always runs. `describe.skipIf` still executes the body of
a `describe`, so any fixture read there has to be lazy — see the `load()`
helpers in `engine.test.ts` and `selection.test.ts`.

## Layout

```
src/
  App.tsx              the whole screen UI
  components/          charts.tsx (hand-rolled SVG), maps, export dialogue, print view
  lib/
    schema.ts          infers questions from column headers
    analyse.ts         counts, breakdowns, coverage, findings, geography resolution
    selection.ts       what goes in an export, and what needs a slide to itself
    pptx.ts            the PowerPoint deck
    report.ts          the Word report
    export.ts          CSV/XLSX tables
    narrative.ts       the sentences the Word report writes
    text.ts            prose vs lists, word and phrase counting
    chartImage.ts      canvas rendering (report charts, word clouds)
    mapImage.ts        map rasterisation for the deck
    gambia.ts          LGAs, constituencies, the register, the deployment, name matching
    period.ts          the campaign period, and the dashboard's view of it
    layout.ts          slide geometry; `place()` throws on anything that would not fit
    theme.ts           every colour and type size in the product
  data/boundaries.ts   real LGA boundaries (geoBoundaries gbOpen, ADM1)
```

Nothing is specific to one country except `gambia.ts`. Point the tool at a form
from another mission and the inference still works; only the maps need Gambian
geography.

## Conventions

- **Comments say why, not what.** Most of the comments in this codebase record
  a bug that was found in a rendered deck. Do not delete them to tidy up.
- **One source of truth per decision.** Colours and type sizes come from
  `theme.ts`; geometry goes through `place()`; answer polarity comes from
  `isInverted`. If you find yourself writing a second copy, fix the first.
- **Every behaviour gets a test**, and the test names read as sentences about
  the product, not about the function.
- **Prose, not shouting.** No emoji anywhere in the product or the code.
- **British English** in anything a user reads.

## Decisions that are easy to undo by accident

- **The gazetteer is the IEC's.** The 53 constituencies and their register
  come from "Total Number of Registered Voters Per Polling Station 2026";
  `REGISTERED_2026` is the only place a voter figure is written and an LGA's
  electorate is the sum of its constituencies. The IEC reports under seven
  regions, so Central River is split back into Kuntaur and Janjanbureh here.
- **A constituency name resolves exactly, by unique prefix, or by one
  letter.** "Latrikunda" can only be Latrikunda Sabiji, and "Kantoro" is
  Kantora; "Brikama" is the start of two constituencies, so it names the area
  and resolves to neither. What does not resolve is shown as written -
  "Westfield", "URR" - on screen and under the deck's table, because
  "constituency not named" reads as missing data when the field was filled in.
- **The constituency map is circles on the IEC's own reference
  points.** `CONSTITUENCY_POINTS` in `gambia.ts` holds a point for
  each of the 53, from "The Gambia - 2026 IEC Constituency Reference
  Points": the IEC names a polling site in each constituency, and the
  point is that site where a second source places it and the named
  locality where it does not. Points, not boundaries, and that is the
  whole reason this works - the published boundaries are the 48
  districts, and the nine constituencies in Serrekunda and the Kombos
  were made by splitting three of them, so a shaded map could only
  ever draw those nine as two blobs. Three earlier attempts at a
  choropleth went in and came out for that reason; the districts are
  gone from `boundaries.ts` with them, and `build_boundaries.py` no
  longer writes them.
  **No names and no key.** `bubbleMapPng` on the deck and `BubbleMap`
  on screen: a circle per constituency heard from, the count written
  inside it, sized by that count. Fifty-three names will never fit a
  country thirty miles across, and a pair of specimen circles under
  the map explained a thing the picture had already said - a circle
  with 2 in it is two reports. **The areas are named instead**, in the
  muted grey, drawn before the circles and stepped up or down until
  clear of every circle and of the name placed before it - and never
  off the edge of its own panel. Kuntaur's circle sits on Kuntaur's
  centroid, so the name stepped up and out of the drawing, where it
  came out as a row of clipped stumps: a name half there reads as a
  fault in the picture.
  **And the towns are named**, smaller and lighter again - `TOWNS` in
  `gambia.ts`, with any town its own area is already named after left
  off. The list is fetched rather than remembered: every OpenStreetMap
  node tagged `place=city` or `place=town` in a box around the country,
  cut down to what a national map can tell apart, with the spellings
  the source gives - "Garowol", "Brikama Ba". Each one is checked
  against the LGA boundaries by point in polygon, and `gambia.test.ts`
  keeps it that way: the hand-placed version of this list had two towns
  a kilometre into Senegal, and a landmark in the wrong country is
  worse than no landmark. The country was drawn with nothing inside it, so a reader who
  does not know The Gambia had only the eight area names to place a
  circle by. A town is dropped rather than drawn over anything: a
  landmark that obscures the data is worse than no landmark.
  **Every map names them**, off the same list and for the same reason -
  `drawTowns`, which every map on the deck calls, and `GambiaMap` and
  `BubbleMap` on screen. The constituency map had towns of its own
  first, grey and named only to the right of their dot, which on a
  country carrying fifty-three circles is a side that is almost always
  taken: those pages came out with two or three towns on them beside a
  shaded map of the same question carrying nine, and a landmark that is
  on one page and not the next reads as a different map. A panel box is
  what each call is given - the country and the Greater Banjul inset
  are two panels of one drawing, and a name placed against the whole
  canvas lands outside its own box, where the clip draws it as a row of
  stumps. Dark with a white halo, which is the one
  treatment that reads everywhere a town lands: the area names are
  white with a dark halo, and a town copying them came out white on
  white where its name fell off the edge of the country onto the paper,
  which Badja Kunda's and Garowol's both do. The name goes beside the
  dot, or under it, or over it, and the town is dropped where none of
  those is clear - including where the dot itself would land on a
  label, which no amount of moving the name can help: Soma stands under
  the "o" of "Mansa Konko". The space already taken is measured as a
  box and not as a circle on the half-width, which kept a town clear
  for half the height of the country and dropped Farafenni for sharing
  a latitude with a name it was nowhere near.
  **Circles are pushed off one another where they overlap.**
  Latrikunda Sabiji, Serekunda, Tallinding Kunjang and Bundungka Kunda
  are inside two kilometres of each other and Jeshwang and Serekunda
  West are 700 metres apart, so even in the inset they land on top of
  one another. A circle moved a kilometre off its own point is worth
  more than two that cannot be read.
  **And held inside their own panel.** The spreading has real work to
  do in the inset, and it pushed a circle up under the "Greater
  Banjul" heading and another out through the left edge, where the
  clip drew them as blue stubs - which reads as a fault in the picture
  rather than as data. Each pass puts them back inside the box, so the
  next one spreads what the edge has just pushed together.
  **Greater Banjul is drawn again beside the country** - `INSET_BOX`,
  Banjul and Kanifing, a hundredth of the land and a sixth of the
  electorate - with a locator box and two leader lines, because
  otherwise a reader has a second map of somewhere and no way of
  telling where. The whole picture is capped at a ratio the caller
  passes, because a wide image is scaled to the page by its width and
  the page knows what the heading left.
  **Counts, never rates.** The coverage map counts reports;
  `addAnswerConstituencyMapSlide` follows every map of a question -
  the shaded one and the pies alike - with the same question counted
  by constituency. The pies needed it as much as the shading did:
  section G is asked on a four-point scale and the country is seven
  areas, so Brikama is twelve constituencies and one pie, and the page
  says where the voter's name was not called out only to the nearest
  region. `countExtraPages` counts the page only where the form names
  a constituency - on the collation form, which names none, the
  dialogue was counting one for every mapped question and the deck was
  drawing none. A constituency often
  holds one report, and shading it "100%" off a single observer is the
  figure this tool exists not to print, while a circle with 1 in it is
  exactly true. The Map tab still shades a question by area and not
  below it.
  **A question's circles are pies.** Every answer, as a wedge, and not
  only the one the area map shades: four reports from a constituency,
  three of them Yes, is a circle three quarters in the Yes colour, and
  that is a composition a reader can trust in a way a rate off four
  reports is not. The colours are `answerFills`, so Yes is the deep
  blue here exactly as on every chart in the deck, and the size still
  carries the count with the figure written inside it - in white over
  a dark outline, because the wedge under the digit may be the pale
  one. **The key comes back with them**: a one-colour circle needs
  none, since a circle with 2 in it is two reports, but a wedge of a
  colour nobody has named says nothing at all. It is `addLegendRow` on
  the slide rather than anything drawn into the picture, so the map is
  sized against what the key leaves.
  **The coordinates are not the IEC's.** The constituency names and
  the polling-stream numbers behind them are; the points are compiled
  from third-party gazetteers. Nothing should describe them as
  official IEC geography. Checked against the LGA boundaries, 52 of
  the 53 fall inside their own area and Upper Fulladu West's sits in
  the river channel, which on a map still reads as the right place.
- **A legend takes the rows it needs.** `legendRows` packs the
  entries and `LEGEND_ROW` is the height of one. "B.4 Which
  candidate/party/coalition organised this event" is answered by five
  alliances, one of them "Team Gambia Alliance", and laid along a
  single row they came to 13.9 inches on a 13.3-inch slide - so
  `place` threw and the campaign deck refused to build at all rather
  than one page coming out wrong. The band grows and the chart gives
  up the room.
  **And an entry too wide for the whole band is shortened** -
  `fitLegendLabel`. Rows do not help where one answer is a sentence:
  the deck still refused to build, and the analyst was left with the
  dialogue and no file at all. A question answered in sentences does
  that, and a column of them classifies as answers rather than as prose
  once enough reports repeat one. The ellipsis says the answer is
  longer than the swatch beside it, and the answer in full is on the
  chart the key names, in the export and on screen.
- **A file reports against seven regions or eight LGAs, and the file
  says which.** The campaign form asks for the Local Government Area and
  offers all eight. The polling-day forms ask for the region and offer
  seven, because the IEC reports Kuntaur and Janjanbureh together as
  Central River and names it after its administrative capital,
  Janjanbureh. Read as eight, a complete seven-region deployment counts
  "7 / 8" and the map hatches Kuntaur, which on these maps means "nobody
  observed here". The name cannot settle it - both divisions call the
  place Janjanbureh - so `divisionOf` reads the evidence: the area
  question's own wording, a report filed from Kuntaur, the form's own
  list of areas in the headers of a question split by area, or a
  Kuntaur constituency filed under Janjanbureh. **The wording is the
  first of those and the default is seven.** It was eight, on the
  argument that reading an eight-area file as seven would report a
  deployment that never reached Kuntaur as complete coverage - but the
  collation form asks for no constituency, asks its areas in one column
  and was filed from no Kuntaur centre, so it had no evidence at all
  and forty pages said "LGA" about a form that says region. Three of
  the four forms ask for the region; the one that asks for the Local
  Government Area says so in the question, which is now read first, and
  the header still has the switch. Everything that groups, counts, shades or divides
  by area goes through `dataset.areas`, and the words come from
  `AREA_WORDS[dataset.division]`, so nothing has its own idea of how many
  areas there are.
- **A form from outside The Gambia still works, without the maps.** When the
  area column's answers do not resolve against the gazetteer, `dataset.geo`
  is false: the tool groups by whatever the file says, calls those groups
  districts rather than areas on screen and in both documents, and draws no
  map, with a line saying why. This is why `district` still appears
  throughout `App.tsx`, `pptx.ts`, `report.ts` and `narrative.ts` after the
  district map was removed - it is the generic word, not the Gambian
  division. Do not tidy it away.
- **A comparison by area accounts for every report it compares.** The
  collation form asks for the region and offers seven, and five of its
  nineteen reports answered "WASSU", "Sibanor", "IEC Banjul" and
  "Gambia college" - a town, a village, a building and a college. They
  resolved to no region, so they were counted nationally and nowhere
  else, and the shares page drew seven columns adding to fourteen under
  a national column of nineteen; the one report that answered Yes to
  D.4 was among them, so the page said somebody had interfered
  nationally and in none of the seven regions. `analyse` keeps them in
  `unplaced` and `areaGroups` is the columns - every place, then the
  gaps - which the deck, the dashboard, the Word report, the print view
  and the exported table all read, so the five cannot disagree about
  what is in the file. **Two kinds of gap**, because an answer this
  gazetteer does not know and no answer at all are different results:
  "Not identified" and "Not stated", `areaGap`. A gap reads last
  however many reports are in it - the page is a comparison between
  places and a gap is not one. **Not the maps**, which may only ever
  draw somewhere that exists, and **not a mean**: `percentageOf`'s bars
  are read one at a time against their own bases, where a stack claims
  to be a whole, which is the line the rounding draws too.
  **And the exported table had no per-area rows at all** - it asked
  `b.byArea[area.code]`, "BJL", which is never a key of anything, over
  the eight LGAs rather than over the groups the file reports against,
  so every row of the one table an analyst opens to check a figure read
  "All areas". `allTables` is the rows, split out of `exportAllTables`
  so a test can read them without a browser.
- **Coverage by constituency is a screen, not a slide.** The deck's page of
  it is gone: on the polling-day form it was a page of one area's
  constituencies, because the form asks the question in a column per area
  and the page was built from whichever single column resolved most often.
  The grouping is still on the dashboard, where it can be scrolled and
  filtered, and the count is on the coverage slide.
- **A question the form splits into a column per area is one question.**
  "B.2 Polling station constituency - Banjul" through "- Basse" is seven
  columns and a report fills the one its station is in; "A.1 Team number"
  is five. Read column by column they are seven questions, six of them
  nearly empty, and every figure drawn from them is a fraction of the
  truth. `splitBase` in `schema.ts` groups them where no row fills two.
- **A clock time is a time, not the number a workbook stores it as.** A date
  cell read without `cellDates` is an Excel serial, so "A.2 Time of arrival"
  classified as numeric and the deck printed a hundred arrival times as a
  total of 46,361. `readClockTimes` rewrites such a column as "07:40" before
  anything classifies it, and leaves alone any column that dates the report
  itself, because `parseDay` reads the serial and the period filter needs it.
- **A column of bare digits is a rating only where a legend says so.**
  "1 2 3 4 5" is one of the scales the tool knows, because the forms
  store a rating as the digit. A count of people answers in the same
  digits, so "E.1 How many polling staff members are present" was drawn
  in the rating palette with 1 shaded as the worst answer on the slide,
  beside "E.1.1 How many of the polling staff are female", which held a
  0 and so was read as the count it is. `classify` now takes the digit
  scale only where the legend names every digit in the column, and a
  number the tool cannot name stays a number.
- **A scale keeps all its points, including the ones nobody used.**
  `matchScale` returns the whole scale, not the points that were
  answered. Section G asks eight questions on Never / Sometimes /
  Mostly / Always; seven were answered on three of those points and the
  eighth was answered Never once, which made it a scale of its own. It
  was dropped from the page that puts the section on one chart - a
  group of one is not a section - and "Mostly" was a different colour
  on it, because `colourFor` places a point along its own scale. The
  better half of a scale is a different half too. The legend is applied
  on the answers the column holds rather than on the scale, so a
  four-point legend still names a column of digits read against the
  five-point one.
  **And one answer still names a scale.** "G.1 Did the polling staff
  check the voter cards?" was answered Always on every report, and a
  column of one answer was ruled to be on no scale at all: it came out
  categorical, so it was missing from the page that puts section G on
  one chart - which is exactly where a reader looks for a question
  nobody had a complaint about - and its own page drew Always in a
  categorical blue while the same word on the next page was the dark
  blue at the good end of the scale. A question every report answered
  the same way is the clearest finding on the form, not a question
  without a scale. **Words only**: "0" is a point of the banded count
  scale and a station where nobody was counted is far commoner than a
  form answered in those bands, so a column of bare numbers stays the
  count it is - the same caution as the digit scales, which `classify`
  takes only where a legend names every digit.
- **A count is charted the best end first, along `COUNT`.** Five staff
  members present is a full complement and the thing a briefing looks
  for, so the chart opens on it, exactly as a rating chart opens on
  Very good. `countScale` holds the bands worst first, as a scale is
  held worst first, and `displayCounts` reverses it for the chart;
  `chartScale` is what every colouring site reads, so the screen and
  the deck agree. The categorical palette put 1 in the deep blue and 2
  in the orange a flagged answer wears - colour saying something about
  a quantity that the quantity did not say.
  **Which end is the bad one is `moreIsWorse`'s decision**, read off
  the same problem vocabulary the findings are ranked by: "how many
  polling staff members are present" wants five, "how many unauthorised
  persons are present" wants none, and the ramp turns round between
  them. Where the wording names no problem, more is the better end.
  **A count is placed by its value, not by its position in the list** -
  `rampColour`, which the deck and the dashboard both ask, so there is
  one of it. Four of five staff present is four fifths of the way along
  the ramp; as the second of three answers it was two thirds of the way
  along and drawn in the colour of a problem. A scale of words has no
  such distances and still steps through `SCALE` by position.
  **And no two answers take the same step of it.** The ramp has five
  colours and a value is rounded onto one of them, so two answers close
  together land on the same colour: "D.2 How many citizen observers are
  present" was answered 0, 1, 2 and 6, and against a range of six both
  1 and 2 rounded to the second step - the legend named two answers in
  one colour, and the national column carried two segments reading 25%
  with nothing to tell them apart. `countSteps` pushes an answer to the
  step after the one before it where the rounding collides, so the ends
  of the ramp stay where the values put them and only what could not be
  told apart moves. Pushing up can run off the end, so what does comes
  back down; six answers and five colours cannot all differ, and there
  the collision is left at the near end, between the two closest values.
  Every step of `COUNT` carries white text, including the warm ones,
  which is why they run dark to mid rather than through the pale orange
  a diverging ramp usually has in the middle: a chart's data labels are
  one colour for the whole chart - PowerPoint allows no other - and 9%
  in white on a pale column is the one thing on the page nobody can
  read. The warm end is redder than `NOT_APPLICABLE`, so a legend
  naming both a band and NA does not name them in the same orange.
- **Six values is five and a tail.** The shares page holds five
  answers, and "E.3 How many citizen observers are present" was
  answered 0, 1, 2, 3, 4 and 9 on eleven reports, so one station with
  nine cost the question that page altogether. `bandsFor` gathers the
  tail into "4 or more" instead. Only for a count of things in a
  polling station: whole numbers, and the band the tail starts at no
  higher than `COUNT_MAX`. It is the cut that has to be small and not
  the largest answer - the largest answer is exactly what the tail is
  for, and on the closing form one station reported 678 citizen
  observers, which under the old test cost the question its page all
  over again. **Nor is the count of distinct answers a test**, and that
  was one too, at most eight: the opening form's E.3 was answered 0, 1,
  2, 3, 4, 5, 6, 9 and 20, every one of them a handful of people
  standing in a polling station, and nine answers lost the question its
  page. What the cap was reaching for is that a tail has to be a tail,
  so the test is the share the tail takes - at most half. A hundred
  reports answered 0 to 99 would otherwise come out as four bands of
  one report and a fifth holding ninety-six. Six distinct voter-list totals are still six sizes of
  station: "3,300 or more" said about one report is not a band. The
  station with 678 is in the exported table and in Data quality.
  `rampColour` has the same limit for the same reason: against a range
  of 678 every other answer came out at one end of the ramp in one
  colour, so a spread that wide is shaded by position instead.
- **A scale is held worst first and charted best first.** `displayCounts`
  reverses it for the chart, and `sectionOverviews` does the same for the
  section's page, so a column stacks Very good at the foot and Very bad
  on top, as the mission's own reference deck draws every one of them.
  `question.scale` does not move: `meanScore`, the better half of the
  scale and `colourFor`'s place along it are all read off it. The screen
  takes its order from `displayCounts` too, so the dashboard and the deck
  read the same way round.
- **The map of a rating is followed by the stations behind it.**
  `poorReports` and `addStationTableSlide`: the area, the constituency
  and the station name, worst first, ten rows to a page, with a column
  the form does not ask for left out rather than filled with blanks. The
  constituency is read through its question rather than through
  `dataset.constituencyColumn`, because the polling-day form asks it in
  a column per area and the settled column is blank for every report
  filed from anywhere else. The table needs no canvas, so it is drawn
  whether or not the maps are.
  **The place is whatever the form calls it** - `stationQuestion` takes
  a name, then a number, then a location, and `placeHead` heads the
  column from that question's own wording. The collation form says only
  "B.2 Collation centre location" about where a report came from, and
  without it the table under section G named the area and nothing else:
  two rows reading "Banjul" and "Janjanbureh", which is a list of
  regions rather than of the centres the mission went to. Anything that
  will not shorten to a heading is headed "Place".
- **So is a follow-up to a Yes/No question.** `namesStations` and
  `answeredReports`, drawn by the same table. "D.1.1 If No to D.1 the
  delay was" is asked only of the reports that said the station did not
  open on time, so its answers are a list of the stations that opened
  late and by how much; the deck counted them and never said which they
  were. The longest answer first, by the number its band starts with,
  because the page is read from the top. It has to be a question with a
  fixed set of answers and a form that names its stations: a follow-up
  asking for a number is a different page, and one offering a tick box
  per option is a block rather than a column, which is why this draws
  one table across both Gambian forms and not seven. The last column is
  headed from the question's own wording - "the delay was:" is
  "Delay" - and anything that will not shorten to a heading is headed
  "Answer" rather than repeating the question; a count is headed "How
  many", because "If Yes, how many approximately?" shortens to nothing
  a table can use.
  **A count asked this way gets the table and no chart at all** -
  `namesStationsOnly`. "D.1.1 If Yes, how many approximately?" was
  answered 89, 34, 57 and 15 by the four stations still holding a
  queue at closing, and counted that is four bands of one report drawn
  as four equal quarters of a column, which says only that four
  different numbers were written down. A follow-up answered in a fixed
  set of words keeps its chart, because the same two answers recurring
  across the stations is a composition worth drawing.
- **A rating question is mapped on the worse end of its scale.**
  `mapKindFor` returns `poor` for it rather than `pie`: four answers pied
  across seven areas holding one or two reports each is a page of
  coloured dots, and what a mission wants off a map of a rating is where
  the day was rated badly - which is what the reference deck maps and
  nothing else. `poorLabels` is the strict bottom half, so the midpoint
  of an odd scale is neither good nor bad, and a form where nobody rated
  anything badly draws no map rather than an empty one.
- **The headline rating gets a page against the clock.** How the day went
  is what the deck opens on; when it went that way is the question a
  mission asks next. `ratingByHour` groups the ratings by the hour of the
  departure reading - the same clock the turnout curve uses, because that
  is when the observer had seen the whole of their visit - and
  `addRatingHourSlide` draws it as stacked counts with the hour's own
  total just over its own column - `axisTop` states the top of the axis
  so the figure can be placed there, and written along one line at the
  head of the chart it sat an inch above the short columns. The clock
  carries no axis title: a clock reads as one, and a line of small
  print under a chart is the first thing a projector loses. The first rating question only: five of these
  would be five pages saying the same thing five ways.
- **A scored question wears the words from its own legend.** The forms put
  the key in a column of its own - "4=Very good 3=Good 2=Bad 1=Very bad" -
  and store the digit, so a rating chart read 1, 2, 3, 4 with the key
  nowhere near it. `parseLegend` reads it once and the whole scale is kept,
  including points nobody used, because "the better half of the scale" is a
  different half otherwise.
- **Turnout is the one thing a polling-day form can say about the day.**
  Every report records how many of a station's voters had voted when the
  observer left and the time they left, so the reports together draw the
  curve. The count is paired with its clock time by the word the two
  questions share - departure - rather than by question code, and the
  page is read after section C rather than in the overview.
  **The departure reading only.** The form asks the same thing on
  arrival, but that figure is what the staff reported had happened before
  the mission was in the room, and counting both would put every station
  on the curve twice, once on the way in and once on the way out; it
  flattened the real curve into a straight line across the day. A form
  that never asks on departure therefore gets no curve, which is correct:
  it has not observed one. `READING_MOMENT` is where that is decided.
  Each point is the mean of those shares, one station one vote: a national
  turnout would need every station in the country, not the observed ones.
  A count of votes cast is charted as that share and not in bands, which
  would put a station of 2,000 beside one of 300 - but only where it is a
  reading taken against a clock time, so "people who voted with a duty
  certificate" stays the count it is. The voter list itself also stays a
  count, because summing it is a real figure.
  **And the curve says how many of the reports it rests on.** A reading
  needs the departure count, the hour it was taken and that station's
  own list total, and a station whose count is larger than its list is
  dropped rather than drawn above 100%, so the curve is often drawn
  from fewer reports than the export holds: "from 26 readings" under a
  front page saying 29 stations visited is a gap the reader is left to
  guess at. `readingBase` writes it - "from 26 of 29 reports", and
  "from 29 readings" where every report gave one - and the deck, the
  Word report and the dashboard all say it.
  **A blank is not a nought.** `Number('')` is 0, so a report that left
  the departure count empty was drawn as a station where nobody had
  voted by the time the observer left, and the hour it was filed under
  came down to meet it. A station that was not counted and a station
  where nothing had happened are different results, and only one of
  them is in the file.
- **A campaign is read day by day.** `byCampaignDay` and
  `addCampaignDaySlide`: a column per day of the campaign, segmented
  by how big the event was - "B.7 Estimated number of participants" -
  and, on a page of its own, by what it cost - "B.6 Relative cost of
  the event". They are the two things the form asks about the event
  itself rather than about the conduct of it, and read across the
  calendar they are the picture of a campaign: whether the crowds came
  in the last week, whether the costly rallies waited for the official
  period. Matched on the wording and on nothing else, because every
  categorical question on the form could be drawn by day and sixty
  such pages would bury the two worth having, and only where the
  answers are a fixed set - a number would have to be banded first,
  and "B.8 Estimated % of female participants" is a rate with a page
  of its own.
  **Counts, not shares**, for the reason the constituency circles are:
  a day often holds one event, and "100% high cost" off a single rally
  is the figure this tool exists not to print.
  **Every day between the first and the last is on the axis**, so a
  day nobody observed is a gap a reader can see rather than a day
  missing from the calendar - unless one mistyped date has made the
  span a year, where only the days that hold something are drawn.
  **The faint dashed rule is the start of the official campaign
  period**, drawn between the day before it and the day itself, and
  the line under the heading says so: a rule across a chart that
  nothing explains is a mark a reader has to guess at. `CAMPAIGN_START`
  in `period.ts` is still the one place that date is written.
- **A worked-out percentage says what it is a share of.** The hedge this
  tool removed was "mean of 36 estimates" beside a figure the form asked
  for as a percentage. "As a share of voters on the voter list" under a
  question headed "Total number of voters who had already voted" is not a
  hedge but the unit, and `Percentage.basis` carries it.
- **A count the form asks for as part of another count is that share.**
  "E.1.1 How many of the polling staff are female" counted in its own
  right says how many observers wrote the digit 4, which is partly a
  picture of how big the stations were: two of five and two of four
  stand in the same bar, and a station staffed by one can never reach
  the fourth bar at all. `parentCount` finds the whole and
  `shareOfParent` draws the share, which replaces the composition page
  rather than joining it. Three things have to agree before one number
  is read as part of another, because reading it wrongly invents a
  denominator: the code says it is a follow-up, both are counts, and
  the wording either points back at the parent ("how many of these")
  or names what it is a part of ("of the polling staff") in a word the
  parent used too. "How many of the party agents were accredited" under
  "How many citizen observers are present" is not a part of it.
  **And the mean of the count beside it.** The share is true of the
  whole deployment and says nothing about one polling station; how many
  women were standing in one is the mission's next question, and the
  answers behind the share are headcounts that average like any other
  count. `countAverage` therefore takes a counted share, where it still
  refuses a question the form asks as a rate, and the strip's total is
  named for what it counts - "Total female", not "Total counted" -
  because the page already writes the whole over every column.
  **Summed, not averaged**, which is where it parts company with
  `percentageOf` and `shareOfRegister`: those average a per-report
  share because the reports hold estimates, and because summing over
  the observed stations would read as a figure for the country. Here
  both numbers are headcounts an observer took standing in the room,
  so "25 of the 47 polling staff observed were women" is complete and
  true of exactly the set it names. `Percentage.counted` carries the
  two numbers and `basisLine` writes them beside the unit, because 53%
  reads the same whether it is 25 of 47 or 2 of 4. A report counting
  more parts than it has wholes is dropped and the base falls by one,
  which is the honest record of it - the polling-day export has one.
  A share summed this way is also split by station type, which a mean
  of estimates is not: the pages around it in section E are split that
  way already.
  **The deck draws it as the 100% stacked page every other question
  gets** - `sharesOfParent`, in place of the big figure - because that
  is the page a reader of this deck already knows how to read. The
  columns are the staff themselves rather than the reports, which is
  the one thing about the page that is not the same as every other, so
  `Shares.unit` says so under the heading and the figure over each
  column counts people. `partLabel` names the counted segment from the
  question's own wording and `restLabel` names the rest of the whole:
  "Female" and "Male", because that is the pair the mission reports and
  "Female / Other" reads as though a third kind of staff had been left
  off the chart. Only for a pair `OPPOSITE` knows; anything else is
  "Other", because the form asked one question and the answer to the
  other one is not in the file. The dashboard and the Word report still show the figure, the
  basis and the two splits as bars.
- **A rating question is found by its scale, not by its section letter.**
  It was `/^J\./`, and the opening form rates one thing in section G, so a
  morning's observation reported nothing at all.
- **A campaign file's front page counts its campaign period too.**
  "Total reports" and "Campaign period" as the first two tiles, where
  the reports being exported straddle 16 November - the same test the
  period filter is offered on, and `periodCounts` takes the export's
  own filter so the pair can be read against each other. A polling-day
  form is one day's work inside the period and a deck already filtered
  to the campaign is the whole of it, so either would print the same
  number twice; a file wholly before it would print a nought. Those
  five tiles stay on one row - a pair split over two rows is a pair a
  reader has to find - and no other page's four-to-a-row changes. The
  caption is two words because the tile grows to hold the lines its
  caption needs, and four words took half an inch off the charts
  below. `lineCount` is what measures them: `linesNeeded` divides the
  characters by the characters a line holds, which said two lines for
  "Reports in campaign period" and the renderer set three, through
  the figure. A tile's text carries no margin of its own either - a
  text box keeps a tenth of an inch at each side unless told
  otherwise, and that tenth drew "Constituencies" as "Constituencie"
  over "s" - and every figure on a row is set at the size the longest
  of them fits, because "26 / 53" wrapped after the slash while "68"
  beside it had room to spare.
- **The coverage slide is the briefing's front page, and carries no
  heading.** The tiles say what the page is - "Polling stations
  visited", "Reports", "Constituencies" - and a word reading
  "Coverage" over them is a label on a thing that has already named
  itself, spending the top of the briefing's first page on it. Polling
  stations visited, LGAs,
  constituencies, polling stations and the headline rating - both the
  share in the better half of its scale and the mean out of that scale,
  because a day rated Good on every report and a day rated Very good on
  every report are both 100% - four to a row and wrapping to a second row, then reports by area, by team and by
  station type. The count of teams is not among them: the size of the
  deployment is the mission's own figure, known before a report was
  filed, and the chart lower down the slide names every team that filed.
  Where the form scores nothing there is no rating to open on, and the
  count of teams keeps the row full. The first tile is the count of
  reports, named for the stations where a form is filled in once per
  station, which is what a briefing opens on.
  **A report that names a station is a station visited.** It was the
  count of distinct numbers, on the argument that two observers at one
  station is one station observed - but a station number is typed, and
  two reports carrying "121212" are two teams in two places far more
  often than they are one station counted twice. The opening form holds
  exactly that pair, and read as one station it reported a deployment
  of 39 where 40 forms had been filled in. Which records are duplicates
  of one another is a question about every other field of a report and
  about the minutes between two submissions, and the mission has its
  own tool for it; this figure must not answer it from the number
  alone. A report that names no station is still not a visit - the
  answer is the only evidence there is - so the two figures can still
  differ, and where they do both are shown; where they do not, the tile
  is left off rather than printed twice.
  **A polling station is a stream, and a polling centre is the building
  it stands in**: the IEC numbers a station with five digits of centre
  and one or two of stream, so 020011, 020012 and 020013 are three
  stations in one centre. A polling-day team walks a centre and files
  from each of its streams, so "stations visited" and "places visited"
  are two different figures and the page carries both -
  `centresObserved`, beside `stationsObserved` and before the country,
  because they are the one pair on the slide a reader compares.
  **The centre is read off the number and never off the name.**
  "B.3 Polling station name" is typed by the observer and "Crab Island
  School" came back spelled three ways; a centre count drawn from
  typing is a count of spellings. A number too short to hold a stream -
  the field half filled in - is its own centre, because this figure may
  only ever understate what was typed, and a form that numbers its
  stations "BA-001" gets no tile at all: there is no centre inside that
  number, and a figure read off it would be the station count under
  another name.
  **The pair is printed even where the two figures are equal**, which
  is where it parts company with the reports tile beside it. Reports
  equalling stations is a property of the form - it is filled in once
  per station - and two tiles reading 40 teach a reader nothing twice.
  Centres equalling stations is a finding about the deployment: every
  station observed stood in a building of its own, which is a different
  day's work from thirteen streams in five schools, and the pair is the
  only way the page can say so. This was the other way round for a day
  and the tile vanished from the file it was written for, because no
  two reports in it shared a centre.
  **A tile's caption takes the lines it needs** and the figure sits
  under them. The caption box was a flat 0.3in with the figure starting
  at 0.4, so the second line of "Polling stations visited" was drawn
  through the top of the number and the tile read "Polling stations"
  with "visited" struck through a 5. The tile grows, as the legend band
  does for a legend that needs two rows.
  **And it takes nothing more than those lines.** The tile was a flat
  1.25in - 1.05 where the tiles wrapped to a second row - plus whatever
  a second caption line added, with its figure set at the 42pt a
  percentage page gives a figure that has a slide to itself. The
  opening form carries seven tiles, so two rows of them stood 2.84in
  deep and left the three charts below 3.56in of the 6.7in the page
  has. A tile is now its own text: a caption of however many lines it
  needs, `TYPE.tileFigure` under it, and a tenth of an inch of air
  above and below. The caption cannot be set smaller - 20pt is the
  floor for everything a slide says - so "Polling stations visited"
  takes two lines in a tile a quarter of the slide wide, and that is
  what the row costs. The station
  type is a ring with the count and the share on it, because two kinds of
  station are a split of one whole and not two quantities to compare. The
  figures come from `stationsObserved`, `stationTypeQuestion` and
  `ratingOf`, so the dashboard shows the same ones. "Constituencies" is
  shown only where the form asks for one; it used to read "0 / 53" on a
  form that never asks, which says the deployment reached none of them.
- **The deck reads in the form's own order.** Coverage first, and then
  section A through to the end, with the turnout curve after section C -
  it is drawn from the reading each observer took as they left, so it
  answers section I rather than the overview, and `TURNOUT_AFTER` is
  where that is written. A deck whose questions include no section C has
  nowhere to put it but the front, where it was. The overall assessments
  are last, because they are section J. There is no
  ranked-findings slide: it put C.7 and F.6 on page four, before section A
  had been reached, and the ranking is on the dashboard and in the Word
  report, which are read rather than presented.
- **A question of a few answers is its shares and then its map.** The
  page that counted the answers - a ring, with the same answers stacked
  across the areas beside it - is not drawn where the shares page is,
  because the shares page says the same thing in the one form that bears
  comparison between places of different size, and the two pages running
  one after the other were a briefing reading itself twice.
  `needsCountsPage` is that decision, read by the deck and by the export
  dialogue, which counts the pages before the analyst presses the button.
  A question the shares page cannot hold keeps its counting page - more
  than five answers, a number in ranges, a cloud of words - and so does
  a question broken down by party, even now that the shares page has a
  party panel of its own: the ring and the two stacked charts beside it
  are read differently - counts per party and per area, against shares
  of each - and a campaign report is read for both.
  A count of a few things - "E.1 How many polling staff members are
  present", answered 1 to 5 and banded one value to a band - is a
  composition like any other and gets the shares page instead of its
  counting page, as every question of a few answers does: a bar chart
  of those answers with the same answers stacked across the areas
  beside it is the shares page again. A number banded into ranges does
  not: an
  area does not hold more or less of "4,000 to 4,999", and a station's
  own number is an identifier. Nor does a question asked as a
  percentage, which is averaged and has its own page. The
  order is fixed in `addQuestionSlides`: the question's own page, then the
  map, and the shares after it where the question had a page of counts.
- **A comparison names every one of its groups.** `CAT_ROW`: a category
  name needs about 1.6 times its own type size of chart height before
  PowerPoint starts printing every other one and dropping the rest, and
  it does it silently. Eight parties stacked over eight Local Government
  Areas in half a slide is twenty points of chart for a name that needs
  twenty-six, so the campaign deck's "by Party" charts named four of the
  eight parties and "by Local Government Area" four of the eight areas -
  and a reader cannot tell that from a form the other four never
  answered. The room comes from the two things on the page that are not
  bars. **The title sits over the question's own chart**, not across the
  slide: a full-width band pushed the charts down an inch and a half and
  the inch and a half came out of the pair, where stacked over its own
  column it costs them nothing and the pair runs from `PAD.top` to
  `PAD.bottom`. **And the key comes off the charts** - `keyBeside` and
  `keyBelow`. A key over the top chart is another row of names, so where
  the pair is squeezed it is drawn once as the slide's own, under the
  question's own ring: the ring is in the same colours, it can afford
  the half inch, and the comparison headings stay centred over their own
  charts. Not under a bar chart - five answers there are five bars of
  one colour, and five swatches beneath them read as a key to those bars
  rather than to the comparisons across the page - so there it goes on
  the first heading's line, where "by Party" leaves most of the width
  unused, and where that will not hold the answers either the chart
  keeps its own legend, which is better everywhere else because it
  follows the chart when the briefing team edits it. The ring gives up its legend
  when the page carries one, because two keys on a page is what the
  briefing team asked to be rid of. Three columns were tried instead and
  taken out again: the bars came out short and the pair needed a key
  each, and a briefing is read for the bars. And `catAxisLabelFrequency`
  states the skip rather than leaving it to PowerPoint, so a page that is
  laid out to hold every name prints every name.
- **Which map a question gets is `mapKindFor`'s decision, and only its.**
  The question naming the area is followed by the map of where the
  reports came from, which is why that map is no longer in the overview;
  a yes/no question is shaded on the answer that matters, which
  `isInverted` knows; anything else with two to five answers gets a pie on
  each area. Every binary question is mapped, not only the three the
  findings ranked highest: "Is there a long queue outside?" matches no
  problem keyword, so the one question a reader most wants on a map was
  the one question never put there.
- **A question's shares are the nation, the kind of station, each
  party and each area, as 100% stacked columns.** `sharesAcross`,
  drawn by `addSharesSlide`, which is the reference deck's page for a
  question. The party panel is drawn where the file names parties -
  the campaign form - and left out where it does not, which is every
  polling-day form.
  Counts cannot be compared between an area holding eighty reports and
  one holding nine, and the columns are of reports rather than of
  answers, so NA is a segment and every column is full height - a
  composition, not the rate the findings table and the maps print.
  **Every point of the scale is on it, used or not** -
  `withEveryPoint`, which is what the section's page has always done.
  "E.3.1 If Yes, did you observe any discrepancy", answered No on all
  four reports that reached it, had an answer set of one and was
  ruled not a composition; it is the clearest result on the form, and
  drawn against both points it says so, in the colours every other
  Yes/No page uses. A scale too long to pad - more than five points
  with NA among them - is left as it was answered, because a page
  drawn on the answers given is better than no page. Every
  column carries its own base above it, as a figure of the slide's own,
  because "Mansa Konko (1)" is half again as long as "Mansa Konko" and
  the names are what decide how much of the page is left for the
  columns, and there is no line under the heading explaining the page:
  a slide that describes its own chart spends on prose the room the
  names below the chart need, and the names were being cut off at the
  foot of it. The sub-line is kept only where it states a unit - which
  answer a map shades, what a turnout figure is a share of, what a mean
  is out of - because a figure whose unit is not written says more than
  the data supports. Every panel's columns are drawn against the same height,
  which is the whole point of the page: a chart takes its legend and its
  category names out of its own plot area, so the legend is the slide's
  own - `addLegendRow` - and the plot area is stated rather than fitted,
  `layout` with `layoutTarget` inner, the same rectangle in every panel
  whatever the names below it do. Sizing each box as the columns plus
  the band `labelBand` asks for came close and no closer: the room a
  label gets is PowerPoint's own measurement of it. `labelBand` still
  sets the rotation and reserves the room the names need under the plot,
  generously, because a stated plot area will not grow and a name with
  too little room is cut off - "Mansa Konko" was drawn as "Mansa K...".
- **A section's page is the section's own questions, not its
  follow-ups.** `sectionOverviews` takes only the top-level codes -
  E.4, not E.4.1. A page headed "Section E" that opened on E.1.2 and
  jumped to E.4 was three of the section's nine questions, and a reader
  looking for E.1 on it did not find it; a follow-up is also asked only
  of the reports whose parent answer led to it, so its bar rests on a
  different base from the bars around it. Follow-ups keep their own
  pages.
- **A follow-up follows the question it follows up.** `nestFollowUps`
  in `schema.ts` puts a question whose code is another's with a part
  added directly after it, whatever the column order is: this export
  writes the F.7.1 block after F.8, so the deck drew F.7, F.8 and then
  went back for F.7.1, and a reader met the answers without the
  question they answer. Everything else keeps the order the file has.
- **A section fills its pages evenly.** Thirteen questions at twelve to
  a page is a page of twelve and a page of one, and D.14 alone under a
  heading reading "Section D" looks like a mistake rather than a
  continuation. `sectionOverviews` divides by the pages it needs, so
  the same two pages hold seven and six. `SECTION_ROWS` is still the
  most one page may hold.
- **A section of questions asked the same way opens on one page.** Ten
  questions answered Yes or No are ten pages of two bars, and a reader
  who has to turn ten of them to find the one that stands out will not
  find it; read as one chart - a row per question, each row a full-width
  100% stacked bar - the section states itself. `sectionOverviews` groups
  by the scale rather than by the answers that were given, because a
  question answered No on every report has an answer set of one and would
  otherwise be split onto a page of its own, which is precisely the
  question worth seeing beside the others. Twelve rows to a page, then
  the section continues on another.
  **And it carries no heading either.** Every row on it is named by its
  own code - C.1, C.2, C.3 - so "Section C" above them says what the
  page has already said, and the page is read for the rows: the room
  the heading took is the rows' now, on a page that holds twelve of
  them.
- **Every question the form asks is in the export list.** The form
  decides what the analysis covers; the tool only decides how to draw
  it. `exportableQuestions` used to keep a text question only where its
  answers were prose, which gets a cloud, or where it named a
  constituency, which gets a chart - so "A.4 Village / Community", "A.5
  Specific location of the event", "B.3 Polling station name" and every
  "If other, please specify" were missing from the dialogue, from the
  dashboard and from the tables export, with nothing anywhere saying
  they had been left out. What is still left out is what the form did
  not ask: the `meta` columns, and the blank and legend columns
  `classify` has already dropped.
  **A question the tool cannot chart is listed as it was written** -
  `listsAnswers` decides which, `writtenAnswers` tallies them, and the
  deck, the dashboard, the Word report and print all draw the same
  table. Fifty villages written by sixty-four observers are fifty bars
  of one, each labelled 2%, which answers a question nobody asked.
  Commonest first, so a repeated answer is at the top of the first
  page, and the count column only where some answer repeats: a column
  of ones is a column of nothing. Nothing is merged by similarity, as
  nothing in a cloud is - "Crab Island School" and "Crab island school"
  are two rows, because collapsing them would be the tool deciding
  which spelling the observer meant. There is no map and no shares
  page after it: "Fajara" is not an answer a second page can say more
  about.
  **The pages are packed by the room the answers need**, not ten to a
  page: `answerPages`, which the deck draws from and the dialogue
  counts from, holds ten rows of one line - what the station tables
  hold - or as few as three of the longest, because PowerPoint grows a
  row to fit its text and draws the last one off the foot of the page.
- **A document says when it was generated, to the minute.**
  `updatedStamp` in `period.ts`: "02.12.2026 16:13" on the deck's cover
  and under the Word report's title. Built digit by digit rather than
  left to `toLocaleString`, which writes the same moment as
  "12/2/2026, 2:05 PM" on a laptop set to another locale, and in local
  time rather than the UTC the period filter reads - a briefing rebuilt
  twice in a morning is told apart by the hour.
- **The deployment is the mission's, and `DEPLOYMENT` is where it is
  written.** Which teams have not reported is what this page is read
  for during a deployment, and the reports cannot answer it: a team
  that has sent nothing in is absent from the file by definition. The
  numbering gets part of it - LTO 01 to 08 with 03 and 06 missing - and
  cannot get the short-term teams at all, because "STO 0401" is a
  region and a team rather than team four hundred and one. So the
  roster is listed in `gambia.ts` beside the register, for the same
  reason: it is the mission's own figure, known before a report was
  filed. The seven LSTO teams are numbered the same way - "LSTO 0102"
  is a region and a team - and the five contact teams are not numbered
  past the third: CT 1 to CT 3, the CO and FPI/EEAS. `withEveryTeam` draws every team on it with nought against the
  ones that have not reported, and a team that files and is not on the
  roster goes after them rather than being dropped - a roster that
  swallowed a report would be worse than one that is out of date; that
  is the sign this list needs correcting. Names are matched on
  `teamKey`, so "lto01" is "LTO 01".
  **A form this holds no roster for falls back to the numbering.**
  `withSilentTeams` fills the gaps between the lowest and the highest
  number that filed, where the names are one prefix and numbers of one
  width and the gaps are fewer than the teams that filed; nothing is
  added past the highest number seen.
  **And a team type with neither a roster nor a report keeps its
  panel**, saying "No reports" where its bars would be, rather than
  leaving the page to read as a deployment of fewer kinds of team.
  The panels fill their slides evenly, as a section fills its pages,
  and every bar on the question is the same depth whichever slide it
  is on: ten short-term teams on one page and three members of
  parliament on the next drew the three as blocks four times as deep,
  which reads as a different unit rather than as a shorter list.
- **The team numbers are exportable whatever they classify as.** Eight
  reports from eight different teams is a column of eight distinct
  values, which is free text by every test this tool has, so the
  closing form had no A.1 slide at all - `exportableQuestions` drops
  text that is neither the constituency nor a word cloud, and `plan`
  would have made a cloud of team numbers out of it anyway. Both ask
  `isTeamQuestion` first now.
- **A team column whose type the export left off is still a type.**
  The collation form heads its last one "A.1 Team number", with the
  "- CT" every other form carries missing, so the page drew a panel
  headed "Team number" saying "No reports" - which is not a kind of
  team and not a gap in the deployment either. Where `DEPLOYMENT`
  leaves exactly one type unaccounted for by the columns that are
  named, that is which column it is, and naming it is the difference
  between a page that says the contact teams have filed nothing and a
  page that does not mention them. Where the roster leaves none or
  several, nothing is guessed: a column that still names no type is a
  panel only if it holds reports, because a report filed is a report
  filed and an empty one is noise.
- **A question code may be typed with a space.** The collation form
  heads one question "E 3.1 If Yes, did you observe any discrepancy",
  and read strictly that is not a code at all: the question lost its
  code, its section, its place after E.3 and the question it follows
  up, and the deck left it out. `CODE` takes a space where the dot
  should be.
- **The teams are a chart per team type.** The form asks for the team
  number once per team type, so the columns are the types and the answers
  in them are the teams: sixty bars on one axis is a wall, and the
  comparison worth drawing is each team beside the others doing the same
  job. `teamColumns` reads those columns from the headers rather than
  from one question, because a report that fills two of them - a team of
  two observers writing both their numbers - makes `splitBase` leave them
  apart, correctly, and they are still one page to a reader. Thirteen
  teams to a column, because a category name needs about 1.6 times its
  type size of chart height before PowerPoint starts printing every other
  one, and a team missing from the axis reads as a team that filed
  nothing.
- **A decimal is a full stop.** Everything this tool writes itself is
  formatted `en-GB`, and a chart's data labels - which PowerPoint renders
  on opening, in the regional settings of the machine it is opened on -
  carry the `[$-409]` locale prefix in their format code so a mean of 3.31
  is not drawn as "3,31". Chart labels needing no decimal do not get one:
  the turnout curve is whole percentages.
- **An LGA is named by its administrative capital.** Banjul, Kanifing,
  Brikama, Kerewan, Mansa Konko, Kuntaur, Janjanbureh, Basse. The regional
  names (West Coast, North Bank, Lower River, Upper River) are aliases that
  still resolve on import, and the area question's own answers are resolved
  too, so one slide never shows both spellings.
- **Yes is dark blue, No is light blue, NA is dark grey — always.** The
  palette does not change with whether Yes is the bad answer on this
  question; which answer is the worrying one is the findings table's
  job. NA was the deck's orange until the closing form, which asks
  seven questions on Never / Sometimes / Mostly / Always and offers N/A
  on each: "Sometimes" is the second point of a four-point scale, which
  is that same orange, so a legend named two different answers in one
  colour. A pale grey was wrong for the opposite reason - on a
  projector it is the one thing nobody can see, and NA is often the
  largest answer on the chart - so it is dark enough to carry white
  text, and no scale point and no categorical fill is grey.
  **And no answer is ever handed a colour another answer on the same
  chart already has.** "H.1 Did the total reconcile" is answered Yes,
  No or N/K, and the third answer, being second in the list, took the
  second categorical fill, which is the deep blue of Yes. `answerFills`
  steps the palette past what is taken, and the deck and the dashboard
  both read it, so the two cannot drift.
- **"N/K" is a non-answer, like NA and DK.** The closing form offers
  Yes, No and N/K to "did the total number of votes reconcile", and an
  observer who did not know did not answer No: counted as one it would
  have been a reconciliation that failed. It is in `NON_ANSWERS`, which
  charts it last and keeps it out of every rate.
- **A shaded map is the deck's blue, pale to deep.** `ACCENT_DEEP` on the
  deck, in the Word report and on screen, with the ramp carrying the rate.
  A flagged question used to be shaded in orange, so two maps of the same
  shape were different colours for a reason no reader could see.
  **Except the map of a rating**, which is `FLAG`: it is the only map a
  rating question gets, it is always of the worse end of the scale, and
  the line under the title says which answers it shades - so the colour
  is a property of the kind of map and not of the question, which is
  what made the old orange unreadable. `mapShade` is the one place
  either is chosen.
- **NA is charted**, last, and excluded from every rate. A question answered
  No on 18 reports and NA on 15 must not be drawn as "100% No". **And
  "N/A" is one of them, not a blank.** It was in `BLANKS`, so the six
  observers who answered N/A to "G.11 Are duty certificate voters added
  to the voter list?" were indistinguishable from six who never reached
  the question, and the deck printed it against a base of three out of
  nine. A question most reports could not answer and a question most
  reports did not reach are different results. A column holding nothing
  but N/A is still dropped: every rate it could carry is nought out of
  nought.
- **A question is never broken down by itself.** The party question compared
  across party is one bar per party answering with its own name.
- **A horizontal bar chart in PowerPoint draws its first category at the
  bottom.** `topDown()` reverses the data so charts read top-down. Time
  questions are drawn as columns so the morning is on the left.
- **Word clouds**: prose is counted by word, with recurring two- and
  three-word phrases kept whole; a column of delimited lists ("GRTS, QTV,
  Kerr Fatou") is counted by whole item instead. Nothing is merged by
  similarity — two spellings of a name stay apart.
- **Multi-answer blocks** are matched on the *last* bracketed group in the
  header, so "B.15 Language(s) of the speeches (Mandinka)" keeps its block.
- **A tick box reads commonest first.** The options come out of the
  form in the order whoever wrote the questionnaire thought of them,
  and what a reader wants off a page of nine of them is which of the
  nine happened most often - a question the page answers at a glance
  when the bars descend and not at all when they do not.
  `displayCounts` sorts a `multi` question by count, which is also by
  share, since each option is a share of the same reports.
- **A tick box is a share of the reports, not of the ticks.** One report
  ticks several options, so the ticks outnumber the reports: Mandinka on
  three reports of four is 75%, and dividing by the ticks drew it as
  43%, which answers a question nobody asked. `analyse` sets a multi
  block's `pct` against `reports`, and the deck writes that share
  beside every bar - the reference deck's own treatment of
  "unauthorised persons".
  **The bar itself is the count.** It was the share rounded to a whole
  number, so an option ticked on one report of 228 was 0% and its bar
  had no length at all: "E.5.1 If Yes, please specify" came out as two
  names and two labels over an empty chart, beside a page where the
  option on two reports had a bar. A count of one and a count of none
  are the difference between something happening and nothing
  happening, and a chart may not draw them the same. The share too
  small to round to a point is written "<1%" - `pctText`, the same
  rule as every other percentage in the deck. The count, the base and the share are
  written together after the bar - "2 of 9 (22%)" - because a
  PowerPoint data label holds one number and the count used to sit in
  the option's name at the far end of the row: the plot area is stated
  and the axis top is `axisTop` of the longest bar, so where each bar
  ends is known and the figures can be written there. The base is in
  every label rather than in a line under the title, which was prose
  where the chart needed the room; the axis stops above the longest bar
  rather than at 100%, because a block whose commonest answer was
  ticked on two reports in thirteen was five stubs in an acre of
  white.
  The share is of every report in the export rather than of the ones
  that reached the question, so a follow-up asked only of the reports
  that answered Yes is not a share of a different denominator on every
  page.
- **The figures no chart carries go in a strip under the question.**
  `questionFigures` and `drawFigureStrip`, on the question's own page
  and on its shares page, in the panel grey: a caption and a figure,
  side by side where they fit and stacked where they do not, because a
  figure wrapped onto a second line reads as two figures.
  **A tick box per party says how many ticked none of them.**
  `blockPresence`: the options are shares of the reports and the rows
  overlap, so the one thing the chart cannot be added up to say is what
  a briefing reads it for - "E.2 Polling agents present" with no agent
  at all is a station nobody was watching. Not for a follow-up block:
  "D.4.1 If Yes, please specify who" is put only to the reports that
  answered Yes, so a report that ticked nothing in it was never asked,
  and counting those as "none" would say nobody interfered where nobody
  was asked.
  **And a count says its mean and its total.** `countAverage`, for a
  question whose wording counts something - how many, the number of -
  and which is not already a rate or a share of a parent count. The
  composition says what share of stations had none and what share had
  four or more, and the mission's next question is the national
  average. **With the answer that set it, where one report wrote more
  than half the total**: the closing form's E.3 was answered 0, 1, 2,
  3, 4 and 678, and a mean of 86.9 citizen observers per polling
  station is true of nowhere and is exactly the figure a mission would
  repeat in public. The mean is what was asked for, so it stands and
  "Highest answer 678" stands beside it. The dashboard and the Word
  report say the same things in their own words, as they do for every
  other figure.
  **The strip counts things and the columns count reports.** They are
  two units on one page and they do not have to agree: "Total counted
  21" under "D.2 How many citizen observers are present" is twenty-one
  observers, and the 20 over the national column beside it is the
  reports that answered - twenty-one reports were filed and one left
  the question blank, so twenty-one observers were counted in twenty
  stations. The two were read as the same figure once the arithmetic
  put them a report apart, which is the hazard of the page. Making
  them agree is the one thing that must not be done: the total is of
  people and the base is of reports, and a `ShareGroup`'s `n` is of
  reports whatever the question counts. What the caption may do is
  name the thing - `partLabel`, "Total female" - which it does where
  the page already carries a second total, and "Mean per report" says
  what the mean is each of.
- **Numbers are counted in bands from the start**, not banded at the chart.
  The bands are what `byArea` and `byParty` hold, so a numeric question can be
  compared across party and area. `countsBy` bands them too, which it
  did not: the station-type panel tallied "678" as written, found no
  such label on the chart and dropped it, so the closing form's page
  said no station had four or more citizen observers while the national
  column beside it said three did.
- **A question that asks for a percentage is averaged, not banded.** B.8 and
  B.9 are already rates, so the figure, the figure by party and the figure by
  LGA is what they get - `isPercentageQuestion` and `percentageOf` in
  `analyse.ts`, drawn by `drawPercentage`, `PercentPanel` and `meanBarsPng`.
  Every bar says how many reports it rests on, the bars run against a fixed
  0-100 track, and the mean is one report one vote - and every percentage
  anywhere in the deck is a whole number, including the share of reports
  a tick box is drawn as. A figure too small to round to 1% is written
  "<1%" rather than "0%", which would say nobody where several reports
  said somebody: the form records an
  estimated share, not a headcount, so there is nothing to weight by that
  would not be invented. The figure stands alone - "mean of 36 estimates"
  beside it read as a hedge, not as a base - and `meanLabel` is the one
  place it is written: whole numbers, except under 10, where B.10's half a
  percent would otherwise be drawn as 0%.
- **A stack is rounded as the one whole it is.** `wholePercents`: the
  shares of a 100% stacked column or bar are floored and the points
  left over go to the largest remainders, so they add to a hundred. A pair of 22.5s rounded one at a time reads "78%" and
  "23%", and D.11's National column on the opening form printed exactly
  that - a reader who adds a two-answer column to 101% is right to
  stop trusting the page. Every 100% stacked column on the shares page,
  every row of a section's page, the dashboard's stacked rows and the
  Word report's all round the same way, because the same question is
  read on all three. A segment the rounding leaves at nought and that
  holds something is written "<1%", as a percentage question's figure
  is. **Only a stack**: a bar chart's shares are rounded one at a time,
  because its bars are read one at a time and the count is printed
  beside the share - 25 constituencies of one report each came out as
  "1 (3%)" over "1 (2%)", and the same count written two ways is a
  fault a reader sees without adding anything up, which nobody does to
  25 bars. The rings are PowerPoint's own arithmetic - it computes a slice's
  share itself from the values, and a label this tool wrote over a ring
  could not be placed, because where the renderer draws the ring inside
  its plot is the renderer's decision.
- **A bar chart of answers writes the count and its share.** "14"
  against a question answered by 29 reports is a figure a reader has
  to divide before it says anything, and a bar chart of counts was the
  one page in the deck that printed the count alone. A PowerPoint data
  label holds one number, so the pair - "14 (48%)" - is written as
  text of the slide's own, in a gutter the plot does not use: the plot
  area is stated and the axis top is the largest count, so where every
  bar ends is known. The share is of the reports that answered, each
  rounded on its own, and written "<1%" where it is too small to round
  to a point. **And the names need more room than they look like
  needing**: PowerPoint keeps about a fifth of an inch between a name
  and the plot, and a stated plot area does not grow to make it, so
  "5" against E.1 came out as a sliver clipped by the edge of the
  chart. The tick-box page reserves the same gap for the same reason.
- **A deck is named "Analysis of" the form.** `defaultTitle` prefixes
  the sheet's own name, because the cover and the file are read by
  someone who would otherwise expect the questionnaire. The cover no
  longer carries the line about which division of the country the deck
  counts; `AREA_WORDS` names it on every page that groups by area.
- **An export is named after the title it was given**, not
  `observer-analysis-<date>`: `exportFileName` slugs the dialogue's title,
  adds the period where one is filtered, then the date. The title starts
  as the form's own name from the sheet (`defaultTitle`), because it is
  printed on a cover as well as on a file.
- **Maps carry a key and no prose.** Title, picture, key - and, on a
  shaded map, the one line saying which answer is shaded and what the
  share is of, which is the unit and not a sentence about the map. A pie
  map's pies are sized by report count and nudged apart where they would
  overlap.
- **The print view is rendered into the body, not into the app.** The
  print stylesheet hides `.app` and shows `.printview`, and a child of a
  `display: none` element cannot be shown by any rule of its own, so
  rendered where it was - inside the app, beside the export dialogue -
  the whole thing was hidden at the moment of printing and "Print / PDF"
  produced one blank page with a header and a footer. `createPortal` in
  `App.tsx` puts it beside the app instead. And it is printed once the
  view is on the page rather than after a fixed wait: `printReady`
  polls on a timer, because `requestAnimationFrame` does not run at all
  in a tab that is not on screen. There are no component tests here -
  `environment: 'node'` - so this one is checked in a browser.
- **An export says which period it covers.** The header offers all period /
  campaign period / before it, and only when the file straddles the start.
  Reports are placed by the date of the event where the form asks for one
  and by the submission date otherwise; one whose date cannot be read
  belongs to no period and the count is shown. The deck, the Word report and
  print all follow the filter, as they do for area and team, and all three
  print `sel.period` on their cover - a document that covered a different
  stretch of time than its reader assumes is the one failure mode here, so
  nothing may take the filter without printing the line. `CAMPAIGN_START` in
  `period.ts` is the one place the date is written.
- **Constituencies belong under their LGA.** The area question and the
  constituency question are a hierarchy, not two lists: the screen gives each
  area a drill-down and the deck a grouped page, and a group never splits
  across a column. Constituency answers are resolved against the gazetteer so
  spelling variants collapse; unrecognised answers stay as written.
- **A 100% stacked chart states its axis: nought to all of it.**
  `FULL_SCALE`, spread into every `percentStacked` chart. PowerPoint
  scales a value axis to the data unless it is told not to, and it does
  that on a percent-stacked chart as well, where the only sensible axis
  is the whole of it: the shares page's National panel holds one
  column, so its only two values are 0.85 and 1.00, and PowerPoint drew
  the axis from 0.75 to 1 and the column two fifths dark under a figure
  reading 85%. A section's page was worse - 95% and 5% along a bar came
  out as half each. The figures this tool writes were right throughout,
  which is what made the pages unreadable rather than merely wrong. The
  axis unit is a fraction, so the top of it is 1; stated as 100 the
  column shrinks to a hundredth of the plot. **LibreOffice draws nought
  to one whatever the file says**, so no render in this repository ever
  showed it - it was found by rendering the deck with PowerPoint itself
  through `PowerPoint.Application` and measuring the pixels. A count
  chart states its nought for the same reason.
- **Nothing on a slide is set below 20pt**, and a question title below 24pt.
  Inside a chart the floor is `CHART_MIN`, four points lower, and a value
  written on a mark is `LABEL_MIN`, four points lower again: a data label
  has only the width of the mark it is on, and at 18pt "100%" did not fit
  a column of a 100% stacked chart, so PowerPoint drew nothing at all,
  and at 14pt it broke "11%" over two lines and set the per cent sign on
  a line of its own. `typefloor.test.ts` enforces all three. The whole
  scale went up two points once the deck had been read on a screen in
  the room, the titles excepted: `MIN`, `CHART_MIN` and `LABEL_MIN`
  moved together, and `mapLabelSize` with them - it was a fiftieth of
  the drawing width, which came to the old floor exactly. The headings
  stayed where they were, because a question title two points larger
  would have met the slide heading above it.
  **`LABEL_MIN` then came back down to 12**, alone, because at 14 the
  wrapped per cent sign was in the deck as shipped: a share written over
  two lines reads as two figures, and a reader at the back counts the
  "%" as a mark of its own. There is nothing to set against it -
  pptxgenjs writes `<a:bodyPr/>` for a data label with no attributes, so
  the box cannot be told not to wrap - and the box is not the mark
  either: PowerPoint sizes it itself, to about a third of the column it
  sits on, so at 12pt "100%" still came out as "10", "0" and "%" on
  three lines in the national column of a shares page an inch wide.
  **So the shares page writes its own figures** - `drawShareValues`,
  text boxes of the slide placed on the segments, one line each and
  never wrapped - which it can do because that page states its plot
  area rather than letting PowerPoint fit it, so where every segment
  lands is known. The tick-box page already wrote its counts this way
  and for the same reason. **The type is 12 wherever the column has
  room for it**, which is what every other figure in the deck is set at
  and what the briefing team reads across the four forms; the panel's
  own columns are the one thing that takes it below that. Eight parties
  leave a column a third of an inch wide and "100%" at 12pt is four
  tenths, so the ends of the figure fell on the paper either side of
  its column, where white type on white is not small print but no
  print at all: the page was read as every figure having slipped
  sideways. `columnFit` and `panelFigureSize` step it down until it
  sits on its column whole, and `COLUMN_MIN` - nine points, the one
  size in the deck below `LABEL_MIN` - is where a figure stops being
  readable on a projector, so a panel whose columns are narrower than
  that goes without its figures altogether. The widest figure the
  panel writes decides the size, so **a panel sets all of its figures
  one size**: sized to its own segment the national column came out at
  20 against 15 in a panel of eight, and sized to its own text "100%"
  came out smaller than the "19%" below it - both of which read as the
  figure saying something about the quantity that the quantity did not
  say. White on a filled mark, the highest contrast on the slide; a
  segment too short to hold a line of it goes without its figure
  rather than printing one across its neighbour.
  **And the figure is centred on its own column.** The box is the
  column itself rather than the slot, which is the column and the gap
  beside it; a white figure wider than its column has its ends on the
  paper, where they cannot be seen.
  **A stated plot area is honoured only as far as the names below it
  allow**, which is the whole of this bug. A name turned through 45
  degrees hangs down and to the left of its own tick, and where the
  first one would run off the left edge of the chart the renderer
  moves the plot right until it fits and takes the room off the
  columns - silently, and after this tool has worked out where to
  write. Three points at the first column and nothing by the last is
  what that looked like, which on a panel of eight parties put the "1"
  of "100%" onto the paper. So `insetFor` reserves the room the names
  need and a little over, measured on every name rather than on the
  longest - a long name in the middle of a panel has the slots before
  it to hang over and costs the columns nothing - and settled over a
  few passes, because reserving it narrows the slots, which leaves the
  names more to hang over. Reserved on both sides although the names
  hang on one: PowerPoint drew a plot stated 70% wide and 30% in as
  70% wide and *centred*, so a one-sided reservation is read one way
  by one renderer and another by the other, and a symmetric one also
  puts the columns under the middle of the panel's own title. Every
  figure now lands within a fifth of a point of its column's centre in
  a render, against three points before.
  **A panel whose names leave it too little goes without its
  figures.** The reservation is capped, and a panel of eight whose
  first name is twenty characters is left with columns narrower than
  `COLUMN_MIN` can write on. That is the honest outcome: the
  alternative is letting the renderer take the room anyway and writing
  the figures where the columns are not.
  The gap between columns is a fifth of a column rather than two
  fifths, for the room it gives the figure. The base over the column
  is written with no margin and no wrap: a text box keeps a tenth of
  an inch at each side unless it is told not to, and "21" came out as
  "2" over "1", which reads as two bases.
- **A mean score is written to one decimal place.** `scoreLabel`, in the
  deck, on the dashboard, in the Word report and in its sentences. Two
  decimals said more than the scale knows: a mean of 3.44 out of 4 is
  drawn from reports that each answered 3 or 4, and the second decimal
  moves with a single report.
- **A category name is wrapped, not cut.** `wrapText` breaks a question
  over the lines the axis has room for, because a category axis label is
  one string and PowerPoint gives it whatever width it decides the axis
  is worth: "C.3 Did you observe any particular problem ..." left the
  reader to guess which problem. The break is written into the label so
  PowerPoint honours it rather than deciding for itself.

## Verifying a deck

Tests can assert the XML of a generated `.pptx` (see `chartorder.test.ts`),
which is the fast loop. For anything visual, render it:

```bash
soffice --headless --convert-to pdf --outdir out deck.pptx
python -c "import fitz; fitz.open('out/deck.pdf')[12].get_pixmap(dpi=70).save('p13.png')"
```

Then look at the image. Several bugs in this tool's history — a dropped word in
a cloud, a legend with no room, bars in reverse — were invisible in the code and
obvious in the render. Maps and word clouds need a browser canvas, so a deck
built in Node has neither; build through the UI when you need to see them.

**LibreOffice is not PowerPoint, and the difference has shipped a wrong
chart.** It fills in what a file leaves unsaid — a percent-stacked axis is
nought to one there whatever the file says, where PowerPoint scales it to the
data. Where the doubt is about what a renderer does rather than about what the
file holds, render with PowerPoint itself:

```powershell
$app = New-Object -ComObject PowerPoint.Application
$pres = $app.Presentations.Open("C:\path\deck.pptx", $true, $false, $false)
$pres.Slides.Item(51).Export("C:\path\s51.png", "PNG", 1400, 788)
$pres.Close(); $app.Quit()
```

A probe deck of one slide, built straight from pptxgenjs with one thing varied
per chart, settles such a question in a single render; measuring the segments
with PIL beats reading them off a screenshot.

## Verifying a document

The Word report converts the same way - `soffice --headless --convert-to pdf`
takes a `.docx` - and Word itself renders through COM, which is what settles a
question about a table:

```powershell
$w = New-Object -ComObject Word.Application
$d = $w.Documents.Open("C:\path\report.docx", $false, $true)
$d.ExportAsFixedFormat("C:\path\report.pdf", 17)
$d.Close(0); $w.Quit()
```

**A width in a Word table is stated in twentieths of a point.** `report.ts`
sets its tables as a percentage, which is right for a table that is a child of
the page: it is measured against the text column and both renderers agree. A
table nested in a cell is measured against something different by each of them,
and a stacked bar built that way - a cell per segment, each as wide as its
share - came out a third of the width it was given. Fix the page size and the
margins in the section, work the content width out from them, and give every
column its `columnWidths` in those units; the last segment takes what the
rounding left, so the bar is the width it was given to the twentieth of a
point.

**And what belongs together says so.** A heading, the line under it and the
figure it introduces are one block, and Word will break between any two of
them: `keepNext` on everything but the last paragraph of the block holds it
together, inside a table as well as outside one - a table row keeps with the
next row when its own paragraphs do. A key and the four bars under it split
over a page break read as two charts, and a figure stranded on a page of its
own reads as a figure about nothing.

## Deployment

The repository is <https://github.com/adama-njie/eom-form-analyzer> and `main`
is published to <https://adama-njie.github.io/eom-form-analyzer/> by
`.github/workflows/pages.yml`, which runs the tests and the build and then
deploys `dist/`. The hosted page is the same single file an analyst would be
emailed: it loads nothing from the network, and a form opened on it is read in
the browser and never uploaded.

Pages itself was switched on by hand once, under Settings → Pages with the
source set to GitHub Actions. `configure-pages` cannot do it: the workflow's
token is not allowed to change that setting, and asking it to (`enablement:
true`) fails the run after a clean build.
