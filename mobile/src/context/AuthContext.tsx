import React, { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { User } from '../types';
import { mobileAuthService } from '../services/mobileService';
import { discoverWorkingBaseUrl, rememberTokenServer, setCachedAuthToken } from '../services/api';

interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    checkToken();
  }, []);

  const checkToken = async () => {
    try {
      await Promise.race([
        discoverWorkingBaseUrl(),
        new Promise((resolve) => setTimeout(resolve, 6000)),
      ]);
      const storedToken = await AsyncStorage.getItem('ksp_mobile_token');
      const storedUser = await AsyncStorage.getItem('ksp_mobile_user');

      if (storedToken && storedUser) {
        setCachedAuthToken(storedToken);
        setToken(storedToken);
        setUser(JSON.parse(storedUser));
        try {
          const res = await mobileAuthService.getMe();
          setUser(res.data);
          await AsyncStorage.setItem('ksp_mobile_user', JSON.stringify(res.data));
        } catch (e) {
          await AsyncStorage.removeItem('ksp_mobile_token');
          await AsyncStorage.removeItem('ksp_mobile_user');
          setCachedAuthToken(null);
          setToken(null);
          setUser(null);
        }
      }
    } catch (error) {
      console.error('Error checking auth', error);
    } finally {
      setIsLoading(false);
    }
  };

  const login = async (username: string, password: string) => {
    // Forget the previous session (token + its server) before picking a server for this login.
    await AsyncStorage.removeItem('ksp_mobile_token');
    setCachedAuthToken(null);
    await discoverWorkingBaseUrl();
    const res = await mobileAuthService.login(username, password);
    await rememberTokenServer(); // this session now always talks to the server that logged it in
    setCachedAuthToken(res.data.token);
    setToken(res.data.token);
    setUser(res.data.user);
    await AsyncStorage.setItem('ksp_mobile_token', res.data.token);
    await AsyncStorage.setItem('ksp_mobile_user', JSON.stringify(res.data.user));
  };

  const logout = async () => {
    try {
      await mobileAuthService.logout();
    } catch (e) {
      // ignore
    } finally {
      await AsyncStorage.removeItem('ksp_mobile_token');
      await AsyncStorage.removeItem('ksp_mobile_user');
      setCachedAuthToken(null);
      setToken(null);
      setUser(null);
    }
  };

  const refreshUser = async () => {
    try {
      const res = await mobileAuthService.getMe();
      setUser(res.data);
      await AsyncStorage.setItem('ksp_mobile_user', JSON.stringify(res.data));
    } catch (e) {
      console.error('Error refreshing user', e);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!token && !!user,
        isLoading,
        login,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
