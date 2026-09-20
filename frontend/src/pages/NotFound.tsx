import React from "react";
import { Box, Typography, Button, Paper } from "@mui/material";
import { Link } from "react-router-dom";
import SearchOffIcon from '@mui/icons-material/SearchOff';

const NotFound: React.FC = () => {
  return (
    <Box
      display="flex"
      justifyContent="center"
      alignItems="center"
      minHeight="80vh"
    >
      <Paper elevation={0} sx={{ p: 5, textAlign: 'center', bgcolor: 'transparent' }}>
        <SearchOffIcon sx={{ fontSize: 100, color: 'text.disabled', mb: 2 }} />
        <Typography variant="h2" fontWeight="bold" color="primary" gutterBottom>
          404
        </Typography>
        <Typography variant="h5" gutterBottom>
          Página no encontrada
        </Typography>
        <Typography variant="body1" color="textSecondary" sx={{ mb: 4 }}>
          Lo sentimos, la página que estás buscando no existe o ha sido movida.
        </Typography>
        <Button 
          variant="contained" 
          component={Link} 
          to="/dashboard"
          size="large"
        >
          Volver al Dashboard
        </Button>
      </Paper>
    </Box>
  );
};

export default NotFound;
