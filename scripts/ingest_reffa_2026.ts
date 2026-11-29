import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config();
import { createClient } from '@supabase/supabase-js';

const sb = createClient(
  (process.env.VITE_SUPABASE_URL || '').trim(),
  (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
);
const TMDB_KEY = (process.env.VITE_TMDB_API_KEY || process.env.TMDB_API_KEY || '').trim();

function makeSlug(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

interface ReffaNom {
  category: string;
  film: string;
  country: string;
  nominee?: string;
  role?: string;
  contentType?: 'movie' | 'series' | 'short_film';
}

const REFFA_2026_NOMS: ReffaNom[] = [
  // Achievement in Casting
  { category: 'Achievement in Casting', film: 'Nawi - Dear Future Me', country: 'Kenya', nominee: 'Roman Pogorzelski', role: 'casting' },
  { category: 'Achievement in Casting', film: 'Two', country: 'Ghana', nominee: 'Nana Gyasi Owusu', role: 'casting' },
  { category: 'Achievement in Casting', film: 'Two', country: 'Ghana', nominee: 'Richmond Ofori', role: 'casting' },
  { category: 'Achievement in Casting', film: 'No Man of God', country: 'Ghana', nominee: 'Ampong Kwaku Kwakye', role: 'casting' },
  { category: 'Achievement in Casting', film: 'Slum Bomber', country: 'Uganda', nominee: 'Maureen Jolly Nankya', role: 'casting' },
  { category: 'Achievement in Casting', film: 'Boda Love', country: 'Kenya', nominee: 'Florence Nduta', role: 'casting' },

  // Achievement in Cinematography
  { category: 'Achievement in Cinematography', film: 'Nawi - Dear Future Me', country: 'Kenya', nominee: 'Klaus Kneist', role: 'cinematographer' },
  { category: 'Achievement in Cinematography', film: 'Nawi - Dear Future Me', country: 'Kenya', nominee: 'Mwende Renata', role: 'cinematographer' },
  { category: 'Achievement in Cinematography', film: 'Two', country: 'Ghana', nominee: 'John Kwame Markin', role: 'cinematographer' },
  { category: 'Achievement in Cinematography', film: 'No Man of God', country: 'Ghana', nominee: 'Kelly Doe', role: 'cinematographer' },
  { category: 'Achievement in Cinematography', film: 'No Man of God', country: 'Ghana', nominee: 'Eric Oppong Appiah', role: 'cinematographer' },
  { category: 'Achievement in Cinematography', film: 'Colours of Fire', country: 'Nigeria', nominee: 'Barnabas Emordi', role: 'cinematographer' },
  { category: 'Achievement in Cinematography', film: 'The Creek', country: 'Nigeria', nominee: 'Tolu Timilehin', role: 'cinematographer' },
  { category: 'Achievement in Cinematography', film: 'Ebinto', country: "Côte d'Ivoire", nominee: 'Mandione Laye Ka', role: 'cinematographer' },
  { category: 'Achievement in Cinematography', film: 'Ebinto', country: "Côte d'Ivoire", nominee: 'Moussa Diallo', role: 'cinematographer' },
  { category: 'Achievement in Cinematography', film: 'Ebinto', country: "Côte d'Ivoire", nominee: 'Elie Josue Dabire', role: 'cinematographer' },
  { category: 'Achievement in Cinematography', film: 'Evi', country: 'Nigeria', nominee: 'Barnabas Emordi', role: 'cinematographer' },

  // Achievement in Costume Design
  { category: 'Achievement in Costume Design', film: 'Colours of Fire', country: 'Nigeria', nominee: 'Valerie Okeke', role: 'costume_designer' },
  { category: 'Achievement in Costume Design', film: 'Ebinto', country: "Côte d'Ivoire", nominee: 'Emma Gaho', role: 'costume_designer' },
  { category: 'Achievement in Costume Design', film: 'Two', country: 'Ghana', nominee: 'Aphua Larbi-Amoah', role: 'costume_designer' },
  { category: 'Achievement in Costume Design', film: 'One Woman One Bra', country: 'Kenya', nominee: 'Vincho Nchogu', role: 'costume_designer' },
  { category: 'Achievement in Costume Design', film: 'Amenfi', country: 'Ghana', nominee: 'Lucy Opoku', role: 'costume_designer' },
  { category: 'Achievement in Costume Design', film: 'Nawi - Dear Future Me', country: 'Kenya', nominee: 'Vivian Njeri Kimotho', role: 'costume_designer' },
  { category: 'Achievement in Costume Design', film: 'Evi', country: 'Nigeria', nominee: 'Kingsley Okoye Rex', role: 'costume_designer' },

  // Achievement in Editing
  { category: 'Achievement in Editing', film: 'Nawi - Dear Future Me', country: 'Kenya', nominee: 'Tobias Schmutzler', role: 'editor' },
  { category: 'Achievement in Editing', film: 'Colours of Fire', country: 'Nigeria', nominee: 'Dolapo Adigun', role: 'editor' },
  { category: 'Achievement in Editing', film: 'Son of the Soil', country: 'Nigeria', nominee: 'Alistair Cave', role: 'editor' },
  { category: 'Achievement in Editing', film: 'Ebinto', country: "Côte d'Ivoire", nominee: 'Penda Ndiaye', role: 'editor' },
  { category: 'Achievement in Editing', film: 'The Creek', country: 'Nigeria', nominee: 'Toka McBaror', role: 'editor' },
  { category: 'Achievement in Editing', film: 'Two', country: 'Ghana', nominee: 'Majeed Abdul Mohammed', role: 'editor' },
  { category: 'Achievement in Editing', film: 'No Man of God', country: 'Ghana', nominee: 'Magdalene Morton', role: 'editor' },

  // Achievement in Hair & Make Up
  { category: 'Achievement in Hair & Make-Up', film: 'Evi', country: 'Nigeria', nominee: 'Tolu Obadipe', role: 'makeup_artist' },
  { category: 'Achievement in Hair & Make-Up', film: 'Evi', country: 'Nigeria', nominee: 'Carina Ojoko', role: 'makeup_artist' },
  { category: 'Achievement in Hair & Make-Up', film: 'Colours of Fire', country: 'Nigeria', nominee: 'Alakpa Uduoghene Beautifly', role: 'makeup_artist' },
  { category: 'Achievement in Hair & Make-Up', film: 'Ebinto', country: "Côte d'Ivoire", nominee: 'Elvine Nandoh', role: 'makeup_artist' },
  { category: 'Achievement in Hair & Make-Up', film: 'Amenfi', country: 'Ghana', nominee: 'Frederick Boateng', role: 'makeup_artist' },
  { category: 'Achievement in Hair & Make-Up', film: 'Adui', country: 'Uganda', nominee: 'Micheal Wawuyo Snr', role: 'makeup_artist' },
  { category: 'Achievement in Hair & Make-Up', film: 'Heaven Must Wait', country: 'Nigeria', nominee: 'Maureen Ifezue', role: 'makeup_artist' },

  // Achievement in Production Design
  { category: 'Achievement in Production Design', film: 'Slum Bomber', country: 'Uganda', nominee: 'Suuna Abubaker', role: 'production_designer' },
  { category: 'Achievement in Production Design', film: 'Amenfi', country: 'Ghana', nominee: 'Emanuel Owusu Sarpong', role: 'production_designer' },
  { category: 'Achievement in Production Design', film: 'Nawi - Dear Future Me', country: 'Kenya', nominee: 'Erixon Kangethe', role: 'production_designer' },
  { category: 'Achievement in Production Design', film: 'Ebinto', country: "Côte d'Ivoire", nominee: 'Franck-Lionel Groude', role: 'production_designer' },
  { category: 'Achievement in Production Design', film: 'The Creek', country: 'Nigeria', nominee: 'Toka McBaror', role: 'production_designer' },
  { category: 'Achievement in Production Design', film: 'Two', country: 'Ghana', nominee: 'Nana Kofi Asihene', role: 'production_designer' },
  { category: 'Achievement in Production Design', film: 'Colours of Fire', country: 'Nigeria', nominee: 'Ayanmo Yakub', role: 'production_designer' },

  // Achievement in Screenplay
  { category: 'Achievement in Screenplay', film: 'Nawi - Dear Future Me', country: 'Kenya', nominee: 'Kevin Schmutzler', role: 'writer' },
  { category: 'Achievement in Screenplay', film: 'Nawi - Dear Future Me', country: 'Kenya', nominee: 'Tobias Schmutzler', role: 'writer' },
  { category: 'Achievement in Screenplay', film: 'No Man of God', country: 'Ghana', nominee: 'Ampong Kwaku Kwakye', role: 'writer' },
  { category: 'Achievement in Screenplay', film: 'Ebinto', country: "Côte d'Ivoire", nominee: 'Armand Gauz', role: 'writer' },
  { category: 'Achievement in Screenplay', film: 'Unvirtuous', country: 'Burkina Faso', nominee: 'Chloé Aïcha Boro', role: 'writer' },
  { category: 'Achievement in Screenplay', film: 'Slum Bomber', country: 'Uganda', nominee: 'Nanfuka Rehema', role: 'writer' },
  { category: 'Achievement in Screenplay', film: 'Slum Bomber', country: 'Uganda', nominee: 'Musa Luswata', role: 'writer' },
  { category: 'Achievement in Screenplay', film: 'Boda Love', country: 'Kenya', nominee: 'Grace Irungu', role: 'writer' },
  { category: 'Achievement in Screenplay', film: 'One Woman One Bra', country: 'Kenya', nominee: 'Vincho Nchogu', role: 'writer' },

  // Achievement in Sound
  { category: 'Achievement in Sound', film: 'Nawi - Dear Future Me', country: 'Kenya', nominee: 'Roman Pogorzelski', role: 'sound_designer' },
  { category: 'Achievement in Sound', film: 'Colours of Fire', country: 'Nigeria', nominee: 'Adam Songbird', role: 'sound_designer' },
  { category: 'Achievement in Sound', film: 'No Man of God', country: 'Ghana', nominee: 'Tito Marshall Gomez', role: 'sound_designer' },
  { category: 'Achievement in Sound', film: 'Vibes - The Movie', country: 'Ghana', nominee: 'Nicholas Nartey', role: 'sound_designer' },
  { category: 'Achievement in Sound', film: 'Two', country: 'Ghana', nominee: 'Ivan Ayitey', role: 'sound_designer' },
  { category: 'Achievement in Sound', film: 'Slum Bomber', country: 'Uganda', nominee: 'Andrew Ahuurra', role: 'sound_designer' },
  { category: 'Achievement in Sound', film: 'Son of the Soil', country: 'Nigeria', nominee: 'Tolu Obanro', role: 'sound_designer' },

  // Achievement in Soundtrack
  { category: 'Achievement in Soundtrack', film: 'Nawi - Dear Future Me', country: 'Kenya', nominee: 'Apuu Mourine', role: 'composer' },
  { category: 'Achievement in Soundtrack', film: 'Colours of Fire', country: 'Nigeria', nominee: 'Gbenga Akinnola', role: 'composer' },
  { category: 'Achievement in Soundtrack', film: 'Evi', country: 'Nigeria', nominee: 'Tolu Obanro', role: 'composer' },
  { category: 'Achievement in Soundtrack', film: 'Vibes - The Movie', country: 'Ghana', nominee: 'Nicholas Nartey', role: 'composer' },
  { category: 'Achievement in Soundtrack', film: 'No Man of God', country: 'Ghana', nominee: 'Tito Marshall Gomez', role: 'composer' },

  // Achievement in Visual Effects
  { category: 'Achievement in Visual Effects', film: 'The Creek', country: 'Nigeria' },
  { category: 'Achievement in Visual Effects', film: 'No Man of God', country: 'Ghana', nominee: 'Peter Kojo Sampah', role: 'vfx' },
  { category: 'Achievement in Visual Effects', film: 'Black Pepper', country: 'Nigeria', nominee: 'Banjo Ayodele', role: 'vfx' },
  { category: 'Achievement in Visual Effects', film: 'Colours of Fire', country: 'Nigeria' },
  { category: 'Achievement in Visual Effects', film: 'Son of the Soil', country: 'Nigeria', nominee: 'Steve Askey', role: 'vfx' },

  // Best Actor (Female)
  { category: 'Best Actor (Female)', film: 'Nawi - Dear Future Me', country: 'Kenya', nominee: 'Michelle Lemuya Ikeny', role: 'actor' },
  { category: 'Best Actor (Female)', film: 'No Man of God', country: 'Ghana', nominee: 'Gadede Segbefia', role: 'actor' },
  { category: 'Best Actor (Female)', film: 'Slum Bomber', country: 'Uganda', nominee: 'Jackline Nafula', role: 'actor' },
  { category: 'Best Actor (Female)', film: 'Monica', country: 'Nigeria', nominee: 'Uche Montana', role: 'actor' },
  { category: 'Best Actor (Female)', film: 'Ebinto', country: "Côte d'Ivoire", nominee: 'Armande Lo', role: 'actor' },
  { category: 'Best Actor (Female)', film: 'Safari', country: 'Nigeria', nominee: 'Osas Ighodaro', role: 'actor' },
  { category: 'Best Actor (Female)', film: 'One Woman One Bra', country: 'Kenya', nominee: 'Sarah Karei', role: 'actor' },

  // Best Actor (Male)
  { category: 'Best Actor (Male)', film: 'Ebinto', country: "Côte d'Ivoire", nominee: 'Ephriam Oka Kouakou', role: 'actor' },
  { category: 'Best Actor (Male)', film: 'No Man of God', country: 'Ghana', nominee: 'Majid Michel', role: 'actor' },
  { category: 'Best Actor (Male)', film: 'The Creek', country: 'Nigeria', nominee: 'Bucci Franklin', role: 'actor' },
  { category: 'Best Actor (Male)', film: 'Two', country: 'Ghana', nominee: 'Gideon Boakye', role: 'actor' },
  { category: 'Best Actor (Male)', film: 'Boda Love', country: 'Kenya', nominee: 'Murunyu Duncan Mungai', role: 'actor' },
  { category: 'Best Actor (Male)', film: 'Heaven Must Wait', country: 'Nigeria', nominee: 'Frederick Leonard', role: 'actor' },
  { category: 'Best Actor (Male)', film: 'Safari', country: 'Nigeria', nominee: 'Emmanuel Mugo', role: 'actor' },

  // Best Supporting Actor (Female)
  { category: 'Best Supporting Actor (Female)', film: 'No Man of God', country: 'Ghana', nominee: 'Bamike Olawunmi', role: 'actor' },
  { category: 'Best Supporting Actor (Female)', film: 'Nawi - Dear Future Me', country: 'Kenya', nominee: 'Michelle Tiren', role: 'actor' },
  { category: 'Best Supporting Actor (Female)', film: 'Ebinto', country: "Côte d'Ivoire", nominee: 'Maud Guerard', role: 'actor' },
  { category: 'Best Supporting Actor (Female)', film: 'Two', country: 'Ghana', nominee: 'Dela Seade', role: 'actor' },

  // Best Supporting Actor (Male)
  { category: 'Best Supporting Actor (Male)', film: 'No Man of God', country: 'Ghana', nominee: 'Adjetey Anang', role: 'actor' },
  { category: 'Best Supporting Actor (Male)', film: 'Evi', country: 'Nigeria', nominee: 'Uzor Arukwe', role: 'actor' },
  { category: 'Best Supporting Actor (Male)', film: 'Slum Bomber', country: 'Uganda', nominee: 'Samuel Kabugo', role: 'actor' },
  { category: 'Best Supporting Actor (Male)', film: 'The Creek', country: 'Nigeria', nominee: 'Kelechi Udegbe', role: 'actor' },
  { category: 'Best Supporting Actor (Male)', film: 'Nawi - Dear Future Me', country: 'Kenya', nominee: 'Ochungo Obiero', role: 'actor' },
  { category: 'Best Supporting Actor (Male)', film: 'Two', country: 'Ghana', nominee: 'Senanu Gbedawo', role: 'actor' },

  // Best Child Actor & Most Promising Actor
  { category: 'Best Child Actor', film: 'Nkinzi', country: 'Uganda', nominee: 'Lubowa Mayra Ariana', role: 'actor' },
  { category: 'Best Child Actor', film: 'Nawi - Dear Future Me', country: 'Kenya', nominee: 'Michelle Lemuya Ikeny', role: 'actor' },
  { category: 'Best Child Actor', film: 'Nawi - Dear Future Me', country: 'Kenya', nominee: 'Joel Liwan', role: 'actor' },
  { category: 'Best Child Actor', film: 'Alechenu', country: 'Nigeria', nominee: 'Royal Aziomaku', role: 'actor' },
  { category: 'Best Child Actor', film: 'No Man of God', country: 'Ghana', nominee: 'Larabie Dimzoure', role: 'actor' },
  { category: 'Best Child Actor', film: 'Son of the Soil', country: 'Nigeria', nominee: 'Ijelu Folajimi', role: 'actor' },

  { category: 'Most Promising Actor', film: 'Slum Bomber', country: 'Uganda', nominee: 'Jackline Nafula', role: 'actor' },
  { category: 'Most Promising Actor', film: 'No Man of God', country: 'Ghana', nominee: 'Gadede Segbefia', role: 'actor' },
  { category: 'Most Promising Actor', film: 'Black Pepper', country: 'Nigeria', nominee: 'Gbubemi Ejeye', role: 'actor' },
  { category: 'Most Promising Actor', film: 'Nawi - Dear Future Me', country: 'Kenya', nominee: 'Michelle Lemuya Ikeny', role: 'actor' },
  { category: 'Most Promising Actor', film: 'Amenfi', country: 'Ghana', nominee: 'Evangelista Adjei', role: 'actor' },
  { category: 'Most Promising Actor', film: 'Unvirtuous', country: 'Burkina Faso', nominee: 'Larabie Dimzoure', role: 'actor' },
  { category: 'Most Promising Actor', film: 'Nkinzi', country: 'Uganda', nominee: 'Simon Peter Walusimbi', role: 'actor' },

  // Best Director
  { category: 'Best Director', film: 'Nawi - Dear Future Me', country: 'Kenya', nominee: 'Vallentine Chelluget', role: 'director' },
  { category: 'Best Director', film: 'Nawi - Dear Future Me', country: 'Kenya', nominee: 'Apuu Mourine', role: 'director' },
  { category: 'Best Director', film: 'Nawi - Dear Future Me', country: 'Kenya', nominee: 'Kevin Schmutzler', role: 'director' },
  { category: 'Best Director', film: 'Nawi - Dear Future Me', country: 'Kenya', nominee: 'Tobias Schmutzler', role: 'director' },
  { category: 'Best Director', film: 'Ebinto', country: "Côte d'Ivoire", nominee: 'Luc Gnepa', role: 'director' },
  { category: 'Best Director', film: 'No Man of God', country: 'Ghana', nominee: 'Ampong Kwaku Kwakye', role: 'director' },
  { category: 'Best Director', film: 'Slum Bomber', country: 'Uganda', nominee: 'Maureen Jolly Nankya', role: 'director' },
  { category: 'Best Director', film: 'One Woman One Bra', country: 'Kenya', nominee: 'Vincho Nchogu', role: 'director' },
  { category: 'Best Director', film: 'Son of the Soil', country: 'Nigeria', nominee: 'Chee Keong Cheung', role: 'director' },
  { category: 'Best Director', film: 'Two', country: 'Ghana', nominee: 'Nana Kofi Asihene', role: 'director' },

  // Best Picture & Regional / Genre / Format categories
  { category: 'Best Picture', film: 'Nawi - Dear Future Me', country: 'Kenya' },
  { category: 'Best Picture', film: 'No Man of God', country: 'Ghana' },
  { category: 'Best Picture', film: 'Colours of Fire', country: 'Nigeria' },
  { category: 'Best Picture', film: 'Ebinto', country: "Côte d'Ivoire" },
  { category: 'Best Picture', film: 'Two', country: 'Ghana' },
  { category: 'Best Picture', film: 'One Woman One Bra', country: 'Kenya' },
  { category: 'Best Picture', film: 'Slum Bomber', country: 'Uganda' },

  { category: 'Best Ghanaian Film', film: 'No Man of God', country: 'Ghana' },
  { category: 'Best Ghanaian Film', film: 'Two', country: 'Ghana' },
  { category: 'Best Ghanaian Film', film: 'Amenfi', country: 'Ghana' },
  { category: 'Best Ghanaian Film', film: 'Vibes - The Movie', country: 'Ghana' },

  { category: 'Best Indigenous Language Film', film: 'Amenfi', country: 'Ghana' },
  { category: 'Best Indigenous Language Film', film: 'Adui', country: 'Uganda' },
  { category: 'Best Indigenous Language Film', film: 'Nawi - Dear Future Me', country: 'Kenya' },
  { category: 'Best Indigenous Language Film', film: 'One Woman One Bra', country: 'Kenya' },
  { category: 'Best Indigenous Language Film', film: 'Sika Fra Mogya', country: 'Ghana' },

  { category: 'Best Debut Film', film: 'Ebinto', country: "Côte d'Ivoire", nominee: 'Luc Gnepa', role: 'director' },
  { category: 'Best Debut Film', film: 'Two', country: 'Ghana', nominee: 'Nana Kofi Asihene', role: 'director' },
  { category: 'Best Debut Film', film: 'Vibes - The Movie', country: 'Ghana', nominee: 'Nicholas Nartey', role: 'director' },
  { category: 'Best Debut Film', film: 'One Woman One Bra', country: 'Kenya', nominee: 'Vincho Nchogu', role: 'director' },
  { category: 'Best Debut Film', film: 'Slum Bomber', country: 'Uganda', nominee: 'Maureen Jolly Nankya', role: 'director' },
  { category: 'Best Debut Film', film: 'Somewhere Near Love', country: 'Nigeria', nominee: 'Gbolahan Gafar', role: 'director' },

  { category: 'Best Comedy Film', film: 'Vibes - The Movie', country: 'Ghana' },
  { category: 'Best Comedy Film', film: 'Family Brouhaha', country: 'Nigeria' },
  { category: 'Best Comedy Film', film: 'Local Trouble', country: 'Nigeria' },
  { category: 'Best Comedy Film', film: 'Boda Love', country: 'Kenya' },
  { category: 'Best Comedy Film', film: 'Three For Trouble', country: 'Nigeria' },
  { category: 'Best Comedy Film', film: 'Dorathy', country: 'Nigeria' },

  { category: 'Best YouTube / Web Film', film: 'Monica', country: 'Nigeria' },
  { category: 'Best YouTube / Web Film', film: 'Me, You and Luna', country: 'Nigeria' },
  { category: 'Best YouTube / Web Film', film: 'Local Trouble', country: 'Nigeria' },
  { category: 'Best YouTube / Web Film', film: "A Mother's Bargain", country: 'Nigeria' },
  { category: 'Best YouTube / Web Film', film: 'Heaven Must Wait', country: 'Nigeria' },
  { category: 'Best YouTube / Web Film', film: 'Trails of Olaide', country: 'Nigeria' },

  { category: 'Best TV Series', film: 'Damalie', country: 'Uganda', contentType: 'series' },
  { category: 'Best TV Series', film: 'House of Klu', country: 'Ghana', contentType: 'series' },
  { category: 'Best TV Series', film: 'La Coach', country: "Côte d'Ivoire", contentType: 'series' },
  { category: 'Best TV Series', film: 'Hustle', country: 'Nigeria', contentType: 'series' },
  { category: 'Best TV Series', film: 'With You Every Moment', country: 'Ghana', contentType: 'series' },
  { category: 'Best TV Series', film: 'Big Boys', country: 'Ghana', contentType: 'series' },
  { category: 'Best TV Series', film: 'After The Ashes', country: 'Uganda', contentType: 'series' },

  { category: 'Best Documentary', film: 'Mama Nike: Queen of Adire', country: 'Nigeria' },
  { category: 'Best Documentary', film: 'Prisoner in My Mind', country: 'South Africa' },
  { category: 'Best Documentary', film: "We Won't Let You Poison Us", country: 'Ghana' },
  { category: 'Best Documentary', film: 'The Journalist Who Never Came Home', country: 'Nigeria' },
  { category: 'Best Documentary', film: 'Shining a Light on Lupus', country: 'Uganda' },

  { category: 'Best Animation', film: 'Tumi', country: 'Ghana' },
  { category: 'Best Animation', film: 'Lion Gwoza', country: 'Nigeria' },
  { category: 'Best Animation', film: 'The Travails of Ajadi', country: 'Nigeria' },
  { category: 'Best Animation', film: "Selase's Adventure", country: 'Ghana' },
  { category: 'Best Animation', film: 'Lice and Shine', country: 'Uganda' },

  { category: 'Best Short Film', film: '1992', country: 'Kenya', contentType: 'short_film' },
  { category: 'Best Short Film', film: 'The House That Never Sleeps', country: 'South Africa', contentType: 'short_film' },
  { category: 'Best Short Film', film: 'Almost Forever', country: 'Ghana', contentType: 'short_film' },
  { category: 'Best Short Film', film: 'Dictatrix', country: 'Ghana', contentType: 'short_film' },
  { category: 'Best Short Film', film: 'Mfuko The Duffle Bag', country: 'Uganda', contentType: 'short_film' },
  { category: 'Best Short Film', film: 'Jimbi', country: 'Uganda', contentType: 'short_film' },
  { category: 'Best Short Film', film: 'Ashes of Accra', country: 'Ghana', contentType: 'short_film' },

  { category: 'Best Student Documentary', film: 'Shadows of the Past', country: 'Ghana', contentType: 'short_film' },
  { category: 'Best Student Documentary', film: 'Fiashidi', country: 'Ghana', contentType: 'short_film' },
  { category: 'Best Student Documentary', film: 'Asanti Nyuki', country: 'Kenya', contentType: 'short_film' },
  { category: 'Best Student Documentary', film: 'Forged Scrap', country: 'Ghana', contentType: 'short_film' },

  { category: 'Best Student Short Film', film: 'Echoes From Home', country: 'Ghana', contentType: 'short_film' },
  { category: 'Best Student Short Film', film: 'Her Dark Past', country: 'Nigeria', contentType: 'short_film' },
  { category: 'Best Student Short Film', film: 'Rekiya', country: 'Nigeria', contentType: 'short_film' },
  { category: 'Best Student Short Film', film: 'Unfinished Ride', country: 'Ghana', contentType: 'short_film' },

  { category: 'Best Student Animation', film: 'Nzo', country: 'Ghana', contentType: 'short_film' },
  { category: 'Best Student Animation', film: 'Smokes and Mirrors', country: 'Ghana', contentType: 'short_film' },

  { category: 'Best Diasporan Film', film: 'Destination Ghana - Pim', country: 'Ghana' },
];

const AFRICAN_COUNTRIES = new Set([
  'Nigeria', 'Ghana', 'Kenya', 'South Africa', 'Uganda', 'Senegal',
  "Côte d'Ivoire", "Cote D'Ivoire", 'Rwanda', 'Burkina Faso', 'Cameroon',
  'Tanzania', 'Ethiopia', 'Egypt', 'Morocco', 'Botswana', 'Mauritius', 'Zimbabwe', 'Zambia',
]);

async function ensurePerson(name: string, awardEntries: any[] = []): Promise<string | null> {
  const { data: existing } = await sb.from('people').select('id, awards').ilike('name', name).limit(1).maybeSingle();
  if (existing) {
    if (awardEntries.length > 0) {
      const cur = Array.isArray(existing.awards) ? existing.awards : [];
      const merged = [...cur];
      for (const aw of awardEntries) {
        if (!merged.some((x: any) => x.org === aw.org && x.year === aw.year && x.category === aw.category && x.work === aw.work)) {
          merged.push(aw);
        }
      }
      await sb.from('people').update({ awards: merged }).eq('id', existing.id);
    }
    return existing.id;
  }
  const slug = `${makeSlug(name)}-${Math.random().toString(36).slice(2, 6)}`;
  const { data: ins, error } = await sb.from('people').insert({ name, slug, awards: awardEntries }).select('id').single();
  if (error) return null;
  return ins.id;
}

async function ensureCredit(filmId: string, personId: string, role: string, characterName?: string | null) {
  const { data: ex } = await sb
    .from('credits')
    .select('id, character_name')
    .eq('film_id', filmId)
    .eq('person_id', personId)
    .eq('role', role)
    .maybeSingle();
  if (!ex) {
    await sb.from('credits').insert({ film_id: filmId, person_id: personId, role, character_name: characterName || null });
  } else if (characterName && !ex.character_name) {
    await sb.from('credits').update({ character_name: characterName }).eq('id', ex.id);
  }
}

async function ensureCompany(name: string, hq = 'Africa'): Promise<string | null> {
  const { data: ex } = await sb.from('companies').select('id').ilike('name', name).limit(1).maybeSingle();
  if (ex) return ex.id;
  const { data: ins } = await sb
    .from('companies')
    .insert({ name, slug: `${makeSlug(name)}-${Math.random().toString(36).slice(2, 5)}`, company_type: 'production', headquarters: hq })
    .select('id')
    .single();
  return ins?.id || null;
}

async function linkFilmCompany(filmId: string, companyId: string, role = 'production') {
  const { data: ex } = await sb.from('film_companies').select('film_id').eq('film_id', filmId).eq('company_id', companyId).maybeSingle();
  if (!ex) await sb.from('film_companies').insert({ film_id: filmId, company_id: companyId, role });
}

async function searchImdbMatch(title: string, country: string, knownNominees: string[]): Promise<string | null> {
  try {
    const r = await fetch(`https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(title.toLowerCase())}.json`, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const j: any = await r.json();
    const hits = (j.d || []).filter((x: any) => x.id?.startsWith('tt') && (x.y == null || x.y >= 2022));
    for (const h of hits) {
      const s = (h.s || '').toLowerCase();
      if (knownNominees.some((n) => n && s.includes(n.split(' ')[0].toLowerCase()))) {
        return h.id;
      }
    }
  } catch {}
  return null;
}

async function searchTmdbMovieOrTv(title: string, country: string, contentType: string, knownNominees: string[]) {
  if (!TMDB_KEY) return null;
  const media = contentType === 'series' ? 'tv' : 'movie';
  try {
    const sr = await fetch(`https://api.themoviedb.org/3/search/${media}?api_key=${TMDB_KEY}&query=${encodeURIComponent(title)}`, { signal: AbortSignal.timeout(6000) });
    if (!sr.ok) return null;
    const sj: any = await sr.json();
    for (const cand of (sj.results || []).slice(0, 3)) {
      const dr = await fetch(`https://api.themoviedb.org/3/${media}/${cand.id}?api_key=${TMDB_KEY}&append_to_response=credits,external_ids`, { signal: AbortSignal.timeout(6000) });
      if (!dr.ok) continue;
      const d: any = await dr.json();
      const prodCountries = (d.production_countries || []).map((c: any) => c.name);
      const originCountries = d.origin_country || [];
      const castNames = [...(d.credits?.cast || []), ...(d.credits?.crew || [])].map((p: any) => (p.name || '').toLowerCase());
      const matchesCountry = prodCountries.includes(country) || (country === 'Nigeria' && originCountries.includes('NG')) || (country === 'Ghana' && originCountries.includes('GH')) || (country === 'Kenya' && originCountries.includes('KE')) || (country === 'South Africa' && originCountries.includes('ZA')) || (country === 'Uganda' && originCountries.includes('UG'));
      const matchesPerson = knownNominees.some((n) => n && castNames.some((cn) => cn.includes(n.toLowerCase())));
      if (matchesCountry || matchesPerson) {
        return { media, data: d };
      }
    }
  } catch {}
  return null;
}

async function main() {
  // Group nominations by film
  const byFilm = new Map<string, { title: string; country: string; contentType: 'movie' | 'series' | 'short_film'; noms: ReffaNom[] }>();
  for (const n of REFFA_2026_NOMS) {
    const key = n.film.toLowerCase();
    if (!byFilm.has(key)) {
      byFilm.set(key, { title: n.film, country: n.country, contentType: n.contentType || 'movie', noms: [] });
    }
    byFilm.get(key)!.noms.push(n);
  }

  console.log(`Processing ${byFilm.size} unique REFFA 2026 African titles...`);
  let matchedDb = 0;
  let matchedTmdb = 0;
  let createdNew = 0;

  for (const [, group] of byFilm.entries()) {
    const knownNominees = [...new Set(group.noms.map((n) => n.nominee).filter(Boolean) as string[])];
    const filmAwards = [...new Set(group.noms.map((n) => n.category))].map((cat) => ({
      org: 'REFFA',
      year: 2026,
      category: cat,
      won: false,
      work: group.title,
    }));

    // 1. Find existing film in Supabase
    let { data: existing } = await sb
      .from('films')
      .select('id, title, slug, poster_url, backdrop_url, synopsis, runtime_minutes, tmdb_id, imdb_id, awards')
      .ilike('title', group.title)
      .order('year', { ascending: false })
      .limit(1)
      .maybeSingle();

    let filmId: string;
    if (existing) {
      matchedDb++;
      filmId = existing.id;
      const curAwards = Array.isArray(existing.awards) ? existing.awards : [];
      const merged = [...curAwards];
      for (const aw of filmAwards) {
        if (!merged.some((x: any) => x.org === 'REFFA' && x.year === 2026 && x.category === aw.category)) merged.push(aw);
      }
      const patch: any = { awards: merged };
      if (existing.poster_url && !existing.backdrop_url) patch.backdrop_url = existing.poster_url;
      await sb.from('films').update(patch).eq('id', filmId);

      // If missing tmdb/poster/synopsis, try TMDB enrichment
      if (!existing.poster_url || !existing.synopsis || !existing.runtime_minutes) {
        const tmdbHit = await searchTmdbMovieOrTv(group.title, group.country, group.contentType, knownNominees);
        if (tmdbHit) {
          matchedTmdb++;
          const d = tmdbHit.data;
          const poster = d.poster_path ? `https://image.tmdb.org/t/p/w500${d.poster_path}` : existing.poster_url;
          const backdrop = d.backdrop_path ? `https://image.tmdb.org/t/p/w1280${d.backdrop_path}` : (existing.backdrop_url || poster);
          await sb.from('films').update({
            tmdb_id: existing.tmdb_id || d.id,
            imdb_id: existing.imdb_id || d.external_ids?.imdb_id || null,
            poster_url: poster,
            backdrop_url: backdrop,
            synopsis: existing.synopsis || d.overview || null,
            runtime_minutes: existing.runtime_minutes || d.runtime || (d.episode_run_time?.[0] ?? null),
          }).eq('id', filmId);
          for (const pc of d.production_companies || []) {
            if (pc?.name) { const cid = await ensureCompany(pc.name); if (cid) await linkFilmCompany(filmId, cid); }
          }
          for (const ca of (d.credits?.cast || []).slice(0, 15)) {
            const pid = await ensurePerson(ca.name);
            if (pid) await ensureCredit(filmId, pid, 'actor', ca.character || null);
          }
          for (const cr of d.credits?.crew || []) {
            if (['Director', 'Writer', 'Screenplay', 'Producer'].includes(cr.job)) {
              const pid = await ensurePerson(cr.name);
              const r = cr.job === 'Director' ? 'director' : cr.job === 'Producer' ? 'producer' : 'writer';
              if (pid) await ensureCredit(filmId, pid, r);
            }
          }
        }
      }
    } else {
      // Check TMDB + IMDb before inserting
      const tmdbHit = await searchTmdbMovieOrTv(group.title, group.country, group.contentType, knownNominees);
      const imdbId = tmdbHit?.data?.external_ids?.imdb_id || (await searchImdbMatch(group.title, group.country, knownNominees));
      const d = tmdbHit?.data;
      if (d) matchedTmdb++;

      const poster = d?.poster_path ? `https://image.tmdb.org/t/p/w500${d.poster_path}` : null;
      const backdrop = d?.backdrop_path ? `https://image.tmdb.org/t/p/w1280${d.backdrop_path}` : poster;
      const year = d?.release_date ? parseInt(d.release_date.slice(0, 4), 10) : (d?.first_air_date ? parseInt(d.first_air_date.slice(0, 4), 10) : 2026);
      const slug = `${makeSlug(group.title)}-${year}-${Math.random().toString(36).slice(2, 5)}`;

      const { data: ins, error } = await sb
        .from('films')
        .insert({
          title: group.title,
          slug,
          year,
          content_type: group.contentType,
          countries: d?.production_countries?.length ? d.production_countries.map((c: any) => c.name) : [group.country],
          genres: d?.genres?.map((g: any) => g.name) || [],
          synopsis: d?.overview || `Official 2026 Regal Film Festival and Awards (REFFA) nominee from ${group.country}.`,
          runtime_minutes: d?.runtime || (d?.episode_run_time?.[0] ?? null),
          poster_url: poster,
          backdrop_url: backdrop,
          tmdb_id: d?.id || null,
          imdb_id: imdbId || null,
          awards: filmAwards,
          source: d ? 'tmdb' : 'reffa',
        })
        .select('id')
        .single();
      if (error || !ins) {
        console.error('Insert fail:', group.title, error?.message);
        continue;
      }
      filmId = ins.id;
      createdNew++;

      if (d) {
        for (const pc of d.production_companies || []) {
          if (pc?.name) { const cid = await ensureCompany(pc.name); if (cid) await linkFilmCompany(filmId, cid); }
        }
        for (const ca of (d.credits?.cast || []).slice(0, 15)) {
          const pid = await ensurePerson(ca.name);
          if (pid) await ensureCredit(filmId, pid, 'actor', ca.character || null);
        }
        for (const cr of d.credits?.crew || []) {
          if (['Director', 'Writer', 'Screenplay', 'Producer'].includes(cr.job)) {
            const pid = await ensurePerson(cr.name);
            const r = cr.job === 'Director' ? 'director' : cr.job === 'Producer' ? 'producer' : 'writer';
            if (pid) await ensureCredit(filmId, pid, r);
          }
        }
      }
    }

    // Reconcile all REFFA 2026 individual nominees
    for (const nom of group.noms) {
      if (!nom.nominee || !nom.role) continue;
      const pid = await ensurePerson(nom.nominee, [
        { org: 'REFFA', year: 2026, category: nom.category, won: false, work: group.title },
      ]);
      if (pid) await ensureCredit(filmId, pid, nom.role);
    }
    console.log(`OK: ${group.title} (${group.country})`);
  }

  console.log(`\nREFFA 2026 summary: ${matchedDb} matched existing DB films, ${createdNew} newly added, ${matchedTmdb} enriched from TMDB.`);
}

main().catch(console.error);
