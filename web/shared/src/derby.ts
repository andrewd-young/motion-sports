export interface DerbyState {
  sport: 'derby';
  title: string;
  detail: string;
  button: string;
}
export interface DerbyAction {
  do: 'hello' | 'pitch';
}

// The ball in the design, mitt up and bat ready. It stands on the scorecard and greets the
// batter on the phone. Drawn to match the turf on golf's scorecard.
export const baseball = `<svg aria-hidden="true" viewBox="-6 4 212 216">
<g fill="none" stroke-linecap="round">
<path d="M82 176v24M118 176v24" stroke="#1B6FD0" stroke-width="13"/>
<path d="M76 190h12M112 190h12" stroke="#fff" stroke-width="4" stroke-linecap="butt"/>
</g>
<path d="M58 214q0-17 22-17h10v17ZM110 214v-17h10q22 0 22 17Z" fill="#fff" stroke="#C9D3DC" stroke-width="2"/>
<path d="M160 92L181 20q3-9 11-7t6 11L170 95Z" fill="#DBA566" stroke="#A8733C" stroke-width="2.5" stroke-linejoin="round"/>
<path d="M181 24l16 5" stroke="#A8733C" stroke-width="3"/>
<path d="M164 94l-5 17" stroke="#16324F" stroke-width="9" stroke-linecap="round"/>
<path d="M46 142q-24-10-25-38M152 142q20-10 14-42" fill="none" stroke="#1B6FD0" stroke-width="12" stroke-linecap="round"/>
<circle cx="165" cy="99" r="10" fill="#F4D3B3" stroke="#C99A72" stroke-width="2.5"/>
<path d="M12 106Q-4 88 3 76Q-1 60 10 60Q12 47 22 53Q31 45 36 58Q46 56 45 71Q53 80 42 92Q36 109 12 106Z" fill="#A9652F" stroke="#74411B" stroke-width="3" stroke-linejoin="round"/>
<path d="M13 64l4 20M24 57l1 25M36 62l-4 21" stroke="#74411B" stroke-width="2.5" stroke-linecap="round"/>
<path d="M10 90q13 9 27-1" fill="none" stroke="#D99A5B" stroke-width="4" stroke-linecap="round"/>
<circle cx="100" cy="126" r="62" fill="#FFFDF7" stroke="#CBBFAB" stroke-width="3"/>
<path d="M44 150A61 61 0 0 0 161 130Q150 170 104 172Q66 172 44 150Z" fill="#ECE3D3"/>
<g fill="none" stroke="#D2412F">
<path d="M50 92Q72 128 54 168M150 92Q128 128 146 168" stroke-width="2.5"/>
<path d="M50 92Q72 128 54 168M150 92Q128 128 146 168" stroke-width="12" stroke-dasharray="2.5 7"/>
</g>
<circle cx="74" cy="146" r="7" fill="#F2A994"/><circle cx="126" cy="146" r="7" fill="#F2A994"/>
<path d="M73 131q10-15 20 0M107 131q10-15 20 0" fill="none" stroke="#16324F" stroke-width="6" stroke-linecap="round"/>
<path d="M83 143h34q-2 21-17 21t-17-21Z" fill="#fff" stroke="#16324F" stroke-width="5" stroke-linejoin="round"/>
<path d="M40 104Q38 46 98 42Q160 44 160 104Q100 84 40 104Z" fill="#1B6FD0"/>
<path d="M40 104Q38 46 98 42Q66 58 66 95Q50 98 40 104Z" fill="#155CB0"/>
<path d="M98 42Q72 60 70 94M98 42Q128 60 131 94" fill="none" stroke="#124E97" stroke-width="2"/>
<circle cx="99" cy="42" r="5" fill="#FFD24A"/>
<path d="M36 105Q100 78 164 105Q171 119 156 117Q100 98 44 117Q29 119 36 105Z" fill="#FFD24A"/>
<path d="M37 112Q100 87 163 112Q163 118 156 117Q100 98 44 117Q38 118 37 112Z" fill="#E3AE2B"/>
<path d="M100 56l4.4 9 9.8 1.4-7.1 6.9 1.7 9.8-8.8-4.6-8.8 4.6 1.7-9.8-7.1-6.9 9.8-1.4Z" fill="#fff"/>
</svg>`;
