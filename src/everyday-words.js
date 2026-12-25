// Words found in at least one in ten of 577 well-known articles, measured in December 2026.
// They turn up everywhere, so one mention of "water" or "horse" says little about two things.

export const EVERYDAY_WORDS = new Set(`
  acid actor adult age agency agriculture air aircraft alcohol angle animal antiquity area arm army art article artist
  atmosphere audience author bacteria band bar battle belief bird birth black block blood blue board body bone book border box
  boy brain branch brand bridge brother brown budget business camera cancer car carbon career cast celebration cell center
  century ceremony chain character child children church citizen city class climate clothing club coast college colony color
  colour combat comedy communication company competition computer conflict construction consumer container cooking country
  court cream crew crime crisis critic crop cuisine culture custom dance danger data daughter day death defense depression
  device diet disaster disease dish distance documentary dog door drawing dress drink drug dust dynasty earth economy
  education egg election element employment energy engineer engineering entertainment environment equipment evil evolution
  experience experiment exploration eye factory faith fame family fan farm farmer fashion fat father fear feet festival
  fiction film fire flight floor flower folk food foot force fossil freedom friend friendship fruit fuel game gas gender
  generation girl glass god gold government grain gravity green growth hair hand harm head health heart heat history home
  honor hope horse hospital house household human hunting husband hypothesis ice identity image independence industry
  information injury innovation insect instrument intelligence interview invasion invention investment iron island job journal
  journalist journey king knowledge label labor laboratory land landscape language law leader leadership leaf leaves leg
  legend letter life lifestyle light liquid literature love machine magazine man manager manufacturing map market marketing
  marriage material meal meat media medicine member memory men message metal migration military milk mind mineral minute money
  month mother motion mountain mouth movement movie museum music mythology name nation nature neck network newspaper night
  novel number ocean office officer oil opinion orange organism organization oxygen pain painting pandemic paper parent park
  partner party passage peace people performance person personality philosopher philosophy photo photograph picture planet
  plant plastic plate play player poet poetry police politics population port portrait poverty power predator president press
  price print production profit protein question race radiation radio rain rank reading reality record recording red religion
  reproduction research restaurant revolution rice ring ritual river road rock room root royal rule safety sale salt sand
  scholar school science scientist sea season security sex sheet shelf shell ship signature silver singer sister skill skin
  sky society software soil soldier son song soul sound space species speech spirit sport spring star state statue steel stone
  storage story strategy street student studio sugar suit summer sun sunlight surface symbol system taste tax teacher team
  technology teeth television temperature territory texture theory time tissue tool tooth tour town trade tradition traffic
  train translation transport travel tree tv universe university vehicle vessel victim victory video village violence voice
  volume war warfare waste water wave wealth weapon weather website week weight white wife wind wine winter woman women wood
  word work world writer writing year yellow youth
`.trim().split(/\s+/))

/** Things whose name usually means something else in a sentence: "saw" is hardly ever the tool. */
export const MISLEADING_WORDS = new Set(`
  back bear can close consist cut even fall fell fly hold kind lay lead left like match may mean might object past post
  present right rise rose run saw second set show sink sort spring stand still subject swallow turn well will
`.trim().split(/\s+/))
