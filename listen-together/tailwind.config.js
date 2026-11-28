import konstaConfig from 'konsta/config';
// Own palette: deep indigo surfaces + coral/amber accents (not Spotify black/green).
export default konstaConfig({
  content: ['./index.html', './src/**/*.{js,jsx}'],
  darkMode: 'class',
  konsta: { colors: { primary: '#ff6b81' } },
  theme: { extend: { colors: { ink: '#14102b', panel: '#201a45', panel2: '#2b2358', coral: '#ff6b81', amber: '#ffb86b', lilac: '#b9a8ff' } } }
});
