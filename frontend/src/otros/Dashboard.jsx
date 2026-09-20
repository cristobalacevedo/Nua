import React, { useState } from "react";
import { api, apiStatus,  } from "../utils/api.ts";
import { Outlet, Link } from "react-router-dom";
import {
  Container,
  Box,
  Typography,
  Drawer,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  TextField,
  IconButton,
  Button,
  Alert,
  CircularProgress,
  Paper,
  Toolbar,
  AppBar,
  Divider,
  Collapse,
  ListItemButton,
} from "@mui/material";
import MenuRoundedIcon from '@mui/icons-material/MenuRounded';
import AccountCircle from '@mui/icons-material/AccountCircle';
import NotificationsNone from '@mui/icons-material/NotificationsNone';
import GroupsRoundedIcon from '@mui/icons-material/GroupsRounded';
import MapsHomeWorkRoundedIcon from '@mui/icons-material/MapsHomeWorkRounded';
import ReceiptRoundedIcon from '@mui/icons-material/ReceiptRounded';
import InsertChartRoundedIcon from '@mui/icons-material/InsertChartRounded';
import CloseIcon from '@mui/icons-material/Close';
import SettingsRoundedIcon from '@mui/icons-material/SettingsRounded';
import ExpandLess from '@mui/icons-material/ExpandLess';
import ExpandMore from '@mui/icons-material/ExpandMore';
//const handleDrawerClose = () => {
  // Lógica para cerrar el drawer
  //console.log("Cerrar drawer");
  //setOpen(true);
//};

const getSessionData = () => {
  const token = sessionStorage.getItem("token");
  return { token, sub: token ? JSON.parse(atob(token.split(".")[1])).sub : null }; // Decodifica el token y obtiene el sub (nombre de usuario)
}

export default function Dashboard() {

  const [open, setOpen] = useState(false);
  const [openPersonas, setOpenPersonas] = useState(false); // controla la sublista de Personas

  const toggleDrawer = (open) => (event) => {
    if (
      event.type === "keydown" &&
      (event.key === "Tab" || event.key === "Shift")
    ) {
      return;
    }
    setOpen(open);
  };

  const handleClickPersonas = () => {
    setOpenPersonas(!openPersonas);
  };

  return (
    <Container maxWidth="md">
      {/* <Box sx={{ mt: 12, mb: 5 }}>
        <Paper sx={{ p: 6, mb: 4}}>
          <Typography variant="h6" gutterBottom>
            Bienvenido al dashboard. Aquí puedes ver información relevante y
            estadísticas.
          </Typography>
        </Paper>
      </Box> */}
 
      <AppBar position="fixed" sx={{ top: 0, left: 0 }}>
        <Toolbar sx={{bgcolor: "#c9b500ff"}}>
          <IconButton
            size="large"
            edge="start"
            color="inherit"
            aria-label="menu"
            sx={{ mr: 2 }}
            onClick={toggleDrawer(true)}
          >
            <MenuRoundedIcon />
          </IconButton>
          <Typography variant="h6" component="div" sx={{ flexGrow: 1, color: "black" }}>
            Nua - Dashboard
          </Typography>
          <Typography variant="body1" sx={{ mr: 2, color: "black" }}>
            Usuario: {getSessionData().sub || "Invitado"}
          </Typography>
          <IconButton color="inherit" sx={{ color: "black" }}>
            <NotificationsNone />
          </IconButton>
    
          <Drawer
            variant="temporary"
            anchor="left"
            sx={{
              width: 240,
              flexShrink: 0,
              [`& .MuiDrawer-paper`]: {
                width: 240,
                boxSizing: "border-box",
                marginTop: "64px",
              },
            }}
            open={open}
            onClose={toggleDrawer(false)}
            onOpen={toggleDrawer(true)}
          >
            <IconButton
              sx={{ mb: 2, marginRight: "auto" }}
              onClick={toggleDrawer(false)}
            >
              <CloseIcon />
            </IconButton>
            <Divider sx={{ mb: 2 }} />
            <List>
              <ListItem button component={Link} to="/dashboard" sx={{ color: "black" }}>
                <ListItemIcon>
                  <InsertChartRoundedIcon />
                </ListItemIcon>
                <ListItemText primary="Dashboard" />
              </ListItem>

              {/* Personas con sublista */}
              <ListItem button onClick={handleClickPersonas} sx={{ color: "black" }}>
                <ListItemIcon>
                  <GroupsRoundedIcon />
                </ListItemIcon>
                <ListItemText primary="Personas" />
                {openPersonas ? <ExpandLess /> : <ExpandMore />}
              </ListItem>
              <Collapse in={openPersonas} timeout="auto" unmountOnExit>
                <List component="div" disablePadding>
                  <ListItem button sx={{ pl: 4, color: "black" }} component={Link} to="personas/propietarios/nuevo" > {/* Link to create new landlord */}
                    <ListItemIcon>
                      <GroupsRoundedIcon />
                    </ListItemIcon>
                    <ListItemText primary="Propietarios" />
                  </ListItem>
                  <ListItem button sx={{ pl: 4, color: "black" }} component={Link} to="personas/arrendatarios">
                    <ListItemIcon>
                      <AccountCircle />
                    </ListItemIcon>
                    <ListItemText primary="Arrendatarios" />
                  </ListItem>
                </List>
              </Collapse>

              <ListItem button component={Link} to="propiedades" sx={{ color: "black" }}>
                <ListItemIcon>
                  <MapsHomeWorkRoundedIcon />
                </ListItemIcon>
                <ListItemText primary="Propiedades" />
              </ListItem>
              <ListItem button component={Link} to="arriendos" sx={{ color: "black" }}>
                <ListItemIcon>
                  <ReceiptRoundedIcon />
                </ListItemIcon>
                <ListItemText primary="Arriendos" />
              </ListItem>
            </List>

            <Divider sx={{ mb: 2 }} />
            <ListItem button component={Link} to="configuracion" sx={{color: "text.secondary"}}>
              <ListItemIcon>
                <SettingsRoundedIcon />
              </ListItemIcon>
              <ListItemText primary="Configuración" />
            </ListItem>
          </Drawer>
         
        </Toolbar>
      </AppBar>

      {/* 👇 Aquí se muestran las páginas hijas, se dibujan los bordes del box, box con tamaño grande */}
      <Box sx={{ mt: 8, mb: 0, p: 2, border: "1px solid #c0c0c0ff", boxShadow: 1, borderRadius: 2, minHeight: "80vh", bgcolor: "white", maxWidth: "1200px", width: "100%", mx: "auto", display: "flex", flexDirection: "column" }}>
        <Outlet />
      </Box>
    </Container>
  );
}