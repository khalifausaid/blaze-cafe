import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import Admin from './Admin';
import Customer from './Customer';
import Checkout from './Checkout';
import './styles.css';

const path = window.location.pathname;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {path.startsWith('/admin') ? (
      <Admin />
    ) : path.startsWith('/account') ? (
      <Customer />
    ) : path.startsWith('/checkout') ? (
      <Checkout />
    ) : (
      <App />
    )}
  </React.StrictMode>
);