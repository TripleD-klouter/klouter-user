// Minimal App.tsx for debugging
console.log('App.tsx loading...');

function App() {
  console.log('App component rendering...');
  
  return (
    <div style={{ 
      padding: '20px', 
      backgroundColor: 'lightblue', 
      minHeight: '100vh',
      fontFamily: 'Arial, sans-serif'
    }}>
      <h1 style={{ color: 'darkblue', fontSize: '24px' }}>
        SocialConnect - Debug Mode
      </h1>
      <p style={{ color: 'black', fontSize: '16px' }}>
        ✅ React is working!
      </p>
      <p style={{ color: 'black', fontSize: '14px' }}>
        Current time: {new Date().toLocaleTimeString()}
      </p>
    </div>
  );
}

console.log('App.tsx loaded, exporting App component');

export default App;