import { describe, expect, it } from 'vitest';
import {
  evaluatePersonMatchCandidates,
  isLikelyCrewRole,
  normalizeParsedPersonEntry,
  parseCreditsMarkdown,
  planFilmCreditReconciliation,
} from './markdownCreditsImport';

describe('markdownCreditsImport', () => {
  it('parses | Actor | Role | markdown tables with aka aliases cleanly', () => {
    const md = `# Afọbájẹ — Cast List

| Actor | Role |
| :--- | :--- |
| Hauwa 'Nananikeji' Issa | Arinola |
| Yemisi Adenekan *(aka Iya Tinko)* | Olori Wuraola |
| Tajudeen Oyewole *(aka Abija Wara)* | Ajangbadi |
`;
    const parsed = parseCreditsMarkdown(md, { filename: 'afobaje_cast_list.md' });
    expect(parsed.title).toBe('Afọbájẹ');
    expect(parsed.entries).toHaveLength(3);

    expect(parsed.entries[0]).toMatchObject({
      creditType: 'cast',
      role: 'actor',
      characterName: 'Arinola',
    });
    expect(parsed.entries[0].person.displayName).toBe("Hauwa 'Nananikeji' Issa");

    expect(parsed.entries[1]).toMatchObject({
      creditType: 'cast',
      role: 'actor',
      characterName: 'Olori Wuraola',
    });
    expect(parsed.entries[1].person.displayName).toBe('Yemisi Adenekan');
    expect(parsed.entries[1].person.aliases).toEqual(['Iya Tinko']);
    expect(parsed.entries[1].person.searchQueries).toEqual(['Yemisi Adenekan', 'Iya Tinko']);
  });

  it('parses bullet cast and crew sections, expands comma lists, and normalizes ALL CAPS', () => {
    const md = `# Spiraling (2024 Series) — Cast and Crew

## Cast

* **Sade:** TONI TONES
* **POLICE OFFICERS:** Kiitan Bukola, Toareed Olanrewaju
* **AYOTIDE:** AKINYOOLA AYOOLA (KAMO STATE)
* **MAMA EKO:** TOLU BASH - OMISH

## Crew

### Camera Department

* **DIRECTOR OF PHOTOGRAPHY:** Ola Cardoso
* **Locations:** ADETEJU OGUNDOYIN, FOR EVENT CONCIERGE, NG ISOKEN OGIEMWONYI
* **VFX Services Provided by (vfx/gfx animation):** SOMTOCHUKWU ONUBOGU FOR SCHUCKS MEDIA

### For Urbangidi & Studio Ogiso

* **Coordinator, Content & Marketplace Initiatives:** Mercy Familusi
`;
    const parsed = parseCreditsMarkdown(md);
    expect(parsed.title).toBe('Spiraling');
    expect(parsed.year).toBe(2024);
    expect(parsed.typeHint).toBe('series');

    const cast = parsed.entries.filter((e) => e.creditType === 'cast');
    const crew = parsed.entries.filter((e) => e.creditType === 'crew');
    expect(cast).toHaveLength(5);

    expect(cast[0].characterName).toBe('Sade');
    expect(cast[0].person.displayName).toBe('Toni Tones');
    expect(cast[1].characterName).toBe('Police Officers');
    expect(cast[1].person.displayName).toBe('Kiitan Bukola');
    expect(cast[2].person.displayName).toBe('Toareed Olanrewaju');

    expect(cast[3].person.displayName).toBe('Akinyoola Ayoola');
    expect(cast[3].person.aliases).toEqual(['Kamo State']);
    expect(cast[4].person.displayName).toBe('Tolu Bash-Omish');

    expect(crew[0]).toMatchObject({ role: 'cinematographer', characterName: null });
    expect(crew[0].person.displayName).toBe('Ola Cardoso');

    const eventConcierge = crew.find((e) => e.person.baseName === 'For Event Concierge');
    expect(eventConcierge?.person.isOrganization).toBe(true);

    const vfxPerson = crew.find((e) => e.person.baseName === 'Somtochukwu Onubogu');
    expect(vfxPerson?.person.companyNote).toBe('Schucks Media');
    expect(vfxPerson?.person.isOrganization).toBe(false);

    const coord = crew.find((e) => e.person.baseName === 'Mercy Familusi');
    expect(coord?.role).toBe('coordinator, content & marketplace initiatives');
  });

  it('infers crew vs cast without headings and flips reversed Person: CrewRole lines', () => {
    const md = `* **Director:** Kayode Kasum
* **Yomi Fashlanso:** Producer
* **Aina Gold:** Elekinrin
`;
    const parsed = parseCreditsMarkdown(md);
    // "Aina Gold: Elekinrin" has unknown section and unknown role -> defaults cast
    expect(parsed.entries[0]).toMatchObject({ creditType: 'crew', role: 'director' });
    expect(parsed.entries[0].person.displayName).toBe('Kayode Kasum');

    expect(parsed.entries[1]).toMatchObject({ creditType: 'crew', role: 'producer' });
    expect(parsed.entries[1].person.displayName).toBe('Yomi Fashlanso');

    expect(isLikelyCrewRole('Director of Photography')).toBe(true);
    expect(isLikelyCrewRole('Aina Gold')).toBe(false);
  });

  it('matches aliases, token swaps, and flags ambiguous candidates for review instead of forcing new', () => {
    const parsedAka = normalizeParsedPersonEntry('Yemisi Adenekan *(aka Iya Tinko)*');
    const aliasHit = evaluatePersonMatchCandidates(parsedAka, [
      { id: 'p-1', name: 'Iya Tinko', film_count: 14, aliases: ['Yemisi Adenekan'] },
    ]);
    expect(aliasHit.status).toBe('matched');
    expect(aliasHit.match?.id).toBe('p-1');

    const parsedSwap = normalizeParsedPersonEntry('ADEDIMEJI LATEEF');
    const swapHit = evaluatePersonMatchCandidates(parsedSwap, [
      { id: 'p-2', name: 'Lateef Adedimeji', film_count: 95, aliases: [] },
    ]);
    expect(swapHit.status).toBe('matched');
    expect(swapHit.match?.id).toBe('p-2');

    // Shared alias across two profiles -> must NOT blindly auto-link or silently create new!
    const parsedAmbig = normalizeParsedPersonEntry('Baba Foyegbe');
    const reviewHit = evaluatePersonMatchCandidates(parsedAmbig, [
      { id: 'p-3', name: 'Murphy Ray Eyiwunmi', film_count: 10, aliases: ['Baba Foyegbe'] },
      { id: 'p-4', name: 'Someone Else', film_count: 8, aliases: ['Baba Foyegbe'] },
    ]);
    expect(reviewHit.status).toBe('review');
    expect(reviewHit.match).toBeNull();
    expect(reviewHit.candidates).toHaveLength(2);
  });

  it('reconciles with existing film credits in-place when role or character is missing', () => {
    const existing = [
      { id: 'cr-1', person_id: 'p-actor', role: 'actor', character_name: null },
      { id: 'cr-2', person_id: 'p-crew-blank', role: '', character_name: null },
      { id: 'cr-3', person_id: 'p-done', role: 'director', character_name: null },
    ];

    const castUpdate = planFilmCreditReconciliation(
      { creditType: 'cast', role: 'actor', characterName: 'Dagogo', rawRoleLabel: 'Dagogo' },
      'p-actor',
      existing,
    );
    expect(castUpdate.syncAction).toBe('update_credit');
    expect(castUpdate.existingCreditId).toBe('cr-1');

    const crewUpdate = planFilmCreditReconciliation(
      { creditType: 'crew', role: 'gaffer', characterName: null, rawRoleLabel: 'Gaffer' },
      'p-crew-blank',
      existing,
    );
    expect(crewUpdate.syncAction).toBe('update_credit');
    expect(crewUpdate.existingCreditId).toBe('cr-2');

    const already = planFilmCreditReconciliation(
      { creditType: 'crew', role: 'director', characterName: null, rawRoleLabel: 'Director' },
      'p-done',
      existing,
    );
    expect(already.syncAction).toBe('already_exists');

    const addSecondRole = planFilmCreditReconciliation(
      { creditType: 'crew', role: 'producer', characterName: null, rawRoleLabel: 'Producer' },
      'p-actor',
      existing,
    );
    expect(addSecondRole.syncAction).toBe('add_credit');
  });

  it('parses 3-column Billing Order tables, skips uncredited placeholders, strips editorial notes, and ignores Notes section', () => {
    const royalOathMd = `# Royal Oath — Cast & Crew

## Cast

### Main Cast
| Billing Order | Actor | Role |
| :---: | :--- | :--- |
| 1 | Chizzy Alichi Mbah | Ugochi |
| — | *(Not listed in credits)* | Udeji |

### Maidens
| Billing Order | Actor | Role |
| :---: | :--- | :--- |
| 19 | Josiah Miralce *(spelled "Miralce" in credits)* | Maiden |

---

## Crew
| Order | Name | Role |
| :---: | :--- | :--- |
| 2 | Oguntade Olaitan | Continuity *(spelled "Continunity" in credits)* |
| 15 | Fatoye Tosin [Tom City] | Gaffer |
| 31 | Tagbo Ifechukwu Ability | Director |

---

## Notes from the Credits
* **Emeka Enwerenmadu:** spelled Emeka Enweremmadu under Crew (Cam Tech).
`;

    const parsed = parseCreditsMarkdown(royalOathMd, { filename: 'royal_oath_cast_and_crew.md' });
    expect(parsed.title).toBe('Royal Oath');

    const cast = parsed.entries.filter((e) => e.creditType === 'cast');
    const crew = parsed.entries.filter((e) => e.creditType === 'crew');

    expect(cast).toHaveLength(2);
    expect(cast[0]).toMatchObject({
      billingOrder: 1,
      role: 'actor',
      characterName: 'Ugochi',
    });
    expect(cast[0].person.displayName).toBe('Chizzy Alichi Mbah');

    expect(cast[1]).toMatchObject({
      billingOrder: 19,
      role: 'actor',
      characterName: 'Maiden',
    });
    expect(cast[1].person.displayName).toBe('Josiah Miralce');
    expect(cast[1].person.aliases).toEqual([]);

    expect(crew).toHaveLength(3);
    expect(crew[0]).toMatchObject({
      billingOrder: 2,
      role: 'continuity',
      characterName: null,
    });
    expect(crew[0].person.displayName).toBe('Oguntade Olaitan');

    expect(crew[1]).toMatchObject({
      billingOrder: 15,
      role: 'gaffer',
    });
    expect(crew[1].person.displayName).toBe('Fatoye Tosin');
    expect(crew[1].person.aliases).toEqual(['Tom City']);

    expect(crew[2]).toMatchObject({
      billingOrder: 31,
      role: 'director',
    });
    expect(crew[2].person.displayName).toBe('Tagbo Ifechukwu Ability');

    // Re-uploading repairs previous numeric role/character bugs in-place cleanly
    const repairCast = planFilmCreditReconciliation(
      { creditType: 'cast', role: 'actor', characterName: 'Ugochi', rawRoleLabel: 'Ugochi' },
      'p-1',
      [{ id: 'cr-num-cast', person_id: 'p-1', role: 'actor', character_name: '1' }],
    );
    expect(repairCast.syncAction).toBe('update_credit');
    expect(repairCast.existingCreditId).toBe('cr-num-cast');

    const repairCrew = planFilmCreditReconciliation(
      { creditType: 'crew', role: 'gaffer', characterName: null, rawRoleLabel: 'Gaffer' },
      'p-2',
      [{ id: 'cr-num-crew', person_id: 'p-2', role: '15', character_name: null }],
    );
    expect(repairCrew.syncAction).toBe('update_credit');
    expect(repairCrew.existingCreditId).toBe('cr-num-crew');
  });
});
