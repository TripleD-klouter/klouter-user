// Ultra-simple test to check if React is working at all
function App() {
  console.log("App component mounted!");
  
  return (
    <div style={{ 
      padding: '50px', 
      backgroundColor: '#f0f0f0', 
      minHeight: '100vh',
      fontFamily: 'Arial, sans-serif'
    }}>
      <h1 style={{ color: 'red', fontSize: '36px' }}>SIMPLE TEST PAGE</h1>
      <p style={{ color: 'black', fontSize: '18px' }}>
        If you see this red heading, React is working!
      </p>
      <div style={{ 
        backgroundColor: 'yellow', 
        padding: '20px', 
        margin: '20px 0',
        border: '2px solid black'
      }}>
        <h2>This should be a yellow box with black border</h2>
        <p>Current time: {new Date().toLocaleString()}</p>
      </div>
    </div>
  );
}

export default App;