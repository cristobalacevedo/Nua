import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import LoginForm from "./components/LoginForm";
import Dashboard from "./pages/dashboard";
import Landlord from "./pages/person/Landlord";
//import Tenant from "./pages/person/Tenant";
//import Property from "./pages/Property";
//import Rental from "./pages/Rental";
//import Settings from "./pages/Settings";

function PrivateRoute({ children }) {
  const token = sessionStorage.getItem("token"); // obtener el token de sessionStorage
  return token ? children : <Navigate to="/login" />;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginForm />} />

        {/* Protected routes */}
        <Route
          path="/dashboard"
          element={ 
            <PrivateRoute>
              <Dashboard />
            </PrivateRoute>
          }
        >
        {/* 👇 rutas hijas que se renderizan dentro de Dashboard */}
       
          <Route path="personas/propietarios" element={<Landlord />} />
         {/* <Route path="/personas/arrendatarios" element={<Tenant />} />
          <Route path="/propiedades" element={<Property />} />
          <Route path="/arriendos" element={<Rental />} />
          <Route path="/configuracion" element={<Settings />} />*/}
        </Route>


        <Route path="*" element={<Navigate to="/login" />} />
      </Routes>
    </BrowserRouter>
  );
}