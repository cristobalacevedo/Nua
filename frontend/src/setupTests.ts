import '@testing-library/jest-dom';
import { configure } from '@testing-library/react';

// findBy* y waitFor esperan hasta 5 s (por defecto, 1 s). Con la cobertura activa y todos los archivos en
// paralelo, el primer render de una página tardaba más de un segundo en el CI y las pruebas fallaban al azar.
// react-router 7 además navega dentro de una transición de React: la URL cambia un instante después del clic.
configure({ asyncUtilTimeout: 5000 });
