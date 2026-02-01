import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { authAPI } from '../services/api';

function Register() {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
    firstName: '',
    lastName: '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const response = await authAPI.register(formData);
      localStorage.setItem('token', response.data.token);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-primary-500 to-primary-700 px-4">
      <div className="max-w-md w-full bg-white dark:bg-gray-800 rounded-lg shadow-xl p-8">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">Create Account</h2>
        {error && (
          <div className="mb-4 p-3 bg-red-100 border border-red-400 text-red-700 rounded">
            {error}
          </div>
        )}
        <form onSubmit={handleSubmit}>
          <input name="username" type="text" placeholder="Username" required onChange={handleChange} className="input-field mb-4" />
          <input name="email" type="email" placeholder="Email" required onChange={handleChange} className="input-field mb-4" />
          <input name="password" type="password" placeholder="Password" required onChange={handleChange} className="input-field mb-4" />
          <input name="firstName" type="text" placeholder="First Name" onChange={handleChange} className="input-field mb-4" />
          <input name="lastName" type="text" placeholder="Last Name" onChange={handleChange} className="input-field mb-6" />
          <button type="submit" disabled={loading} className="w-full btn-primary py-3">
            {loading ? 'Creating Account...' : 'Sign Up'}
          </button>
        </form>
        <div className="mt-6 text-center">
          <Link to="/login" className="text-primary-600">Already have an account? Sign in</Link>
        </div>
      </div>
    </div>
  );
}

export default Register;
