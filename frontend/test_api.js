import axios from 'axios';

async function testApi() {
  try {
    const res = await axios.post('http://127.0.0.1:8000/api/auth/login/', {
      username: 'testadmin',
      password: 'testpass'
    });
    console.log("Login token:", res.data.access);
    
    const token = res.data.access;
    const banks = await axios.get('http://127.0.0.1:8000/api/banks/', {
      headers: { Authorization: `Bearer ${token}` }
    });
    console.log("Banks data:", banks.data);
  } catch (e) {
    console.error("Error:", e.response ? e.response.data : e.message);
  }
}

testApi();
