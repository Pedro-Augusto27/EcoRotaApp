import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Image,
  Switch,
  ActivityIndicator,
  ScrollView,
  Platform,
  LogBox
} from 'react-native';
import * as SQLite from 'expo-sqlite';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import { Accelerometer } from 'expo-sensors';
import * as ImagePicker from 'expo-image-picker';

// 1. Silenciar avisos de Push Remoto no Expo Go (Android)
LogBox.ignoreLogs([
  'expo-notifications: Android Push notifications',
  'Android Push notifications (remote notifications)',
]);

const Notifications = require('expo-notifications');

// 2. Configuração Global de Notificação em Primeiro Plano
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

interface RegistroEco {
  id: number;
  titulo_ponto: string;
  peso_kg: number;
  tipo_residuo: string;
  latitude: number;
  longitude: number;
  status_movimento: string;
  imagem_uri: string | null;
  data_hora: string;
  status: string;
}

const STORAGE_THEME_KEY = '@ecorota:theme';
const STORAGE_USER_KEY = '@ecorota:user_name';

export default function App() {
  const [db, setDb] = useState<SQLite.SQLiteDatabase | null>(null);
  const [registros, setRegistros] = useState<RegistroEco[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // Estados do Formulário e Perfil
  const [nomeAgente, setNomeAgente] = useState<string>('Agente Ambiental');
  const [editandoNome, setEditandoNome] = useState<boolean>(false);
  const [tituloPonto, setTituloPonto] = useState('');
  const [pesoKg, setPesoKg] = useState('');
  const [tipoResiduo, setTipoResiduo] = useState('');
  const [imagemUri, setImagemUri] = useState<string | null>(null);
  const [isDarkMode, setIsDarkMode] = useState(false);

  // Sensores
  const [location, setLocation] = useState<Location.LocationObject | null>(null);
  const [statusMovimento, setStatusMovimento] = useState<string>('Calibrando sensor...');

  useEffect(() => {
    async function initApp() {
      try {
        // A. Carregar Preferências (AsyncStorage)
        const savedTheme = await AsyncStorage.getItem(STORAGE_THEME_KEY);
        if (savedTheme !== null) setIsDarkMode(savedTheme === 'dark');

        const savedUser = await AsyncStorage.getItem(STORAGE_USER_KEY);
        if (savedUser !== null) setNomeAgente(savedUser);

        // B. Configurar Notificações Locais
        if (Platform.OS === 'android') {
          await Notifications.setNotificationChannelAsync('ecorota-channel', {
            name: 'Alertas EcoRota',
            importance: Notifications.AndroidImportance.MAX,
          });
        }
        await Notifications.requestPermissionsAsync();

        // C. Inicializar SQLite (API Moderna)
        const database = await SQLite.openDatabaseAsync('ecorota_db.db');
        setDb(database);
        await database.execAsync(`
          CREATE TABLE IF NOT EXISTS coletas (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            titulo_ponto TEXT NOT NULL,
            peso_kg REAL NOT NULL,
            tipo_residuo TEXT,
            latitude REAL NOT NULL,
            longitude REAL NOT NULL,
            status_movimento TEXT NOT NULL,
            imagem_uri TEXT,
            data_hora TEXT NOT NULL,
            status TEXT NOT NULL
          );
        `);

        // D. Iniciar Sensores (GPS + Acelerômetro)
        await obterGeolocalizacao();
        iniciarMonitorMovimento();

        // E. Carregar Registros
        await carregarRegistros(database);
      } catch (error) {
        console.error('Erro na inicialização:', error);
        Alert.alert('Erro', 'Falha ao inicializar banco SQLite ou sensores.');
      } finally {
        setLoading(false);
      }
    }

    initApp();
  }, []);

  // GPS (Expo Location)
  async function obterGeolocalizacao() {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permissão Negada', 'Ative o GPS para registrar coordenadas de coleta.');
      return;
    }
    const loc = await Location.getCurrentPositionAsync({});
    setLocation(loc);
  }

  // Acelerômetro (Regra de Negócio: A = sqrt(x² + y² + z²))
  function iniciarMonitorMovimento() {
    Accelerometer.setUpdateInterval(500);
    Accelerometer.addListener((data) => {
      const aceleracaoTotal = Math.sqrt(data.x * data.x + data.y * data.y + data.z * data.z);
      if (aceleracaoTotal > 1.5) {
        setStatusMovimento('🚶 Em Deslocamento (Caminhada Ativa)');
      } else {
        setStatusMovimento('🛑 Parado no Ponto de Coleta');
      }
    });
  }

  // Câmera (Expo ImagePicker)
  async function fotografarEvidencia() {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permissão Negada', 'É necessário permitir o acesso à câmera.');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      allowsEditing: true,
      quality: 0.5,
    });

    if (!result.canceled) {
      setImagemUri(result.assets[0].uri);
    }
  }

  // AsyncStorage: Salvar Tema
  async function toggleTheme(val: boolean) {
    setIsDarkMode(val);
    try {
      await AsyncStorage.setItem(STORAGE_THEME_KEY, val ? 'dark' : 'light');
    } catch (e) {
      console.error(e);
    }
  }

  // AsyncStorage: Salvar Nome do Usuário
  async function salvarNomeUsuario() {
    setEditandoNome(false);
    try {
      await AsyncStorage.setItem(STORAGE_USER_KEY, nomeAgente.trim() || 'Agente Ambiental');
    } catch (e) {
      console.error(e);
    }
  }

  // SQLite: READ (SELECT)
  async function carregarRegistros(databaseInstance?: SQLite.SQLiteDatabase) {
    const activeDb = databaseInstance || db;
    if (!activeDb) return;
    try {
      const rows = await activeDb.getAllAsync<RegistroEco>('SELECT * FROM coletas ORDER BY id DESC;');
      setRegistros(rows);
    } catch (e) {
      console.error(e);
    }
  }

  // SQLite: CREATE (INSERT) + Notificação Local (5s)
  async function handleSalvarRegistro() {
    if (!tituloPonto.trim() || !pesoKg.trim()) {
      Alert.alert('Campos Obrigatórios', 'Informe o local da coleta e o peso estimado (kg).');
      return;
    }
    if (!location) {
      Alert.alert('Aguarde', 'Capturando coordenadas GPS...');
      await obterGeolocalizacao();
      return;
    }
    if (!db) return;

    try {
      const dataHora = new Date().toLocaleString('pt-BR');
      const pesoNumerico = parseFloat(pesoKg.replace(',', '.')) || 1.0;

      await db.runAsync(
        `INSERT INTO coletas 
        (titulo_ponto, peso_kg, tipo_residuo, latitude, longitude, status_movimento, imagem_uri, data_hora, status) 
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          tituloPonto.trim(),
          pesoNumerico,
          tipoResiduo.trim() || 'Reciclável Misto',
          location.coords.latitude,
          location.coords.longitude,
          statusMovimento,
          imagemUri,
          dataHora,
          'Aguardando Coleta',
        ]
      );

      // Disparo de Notificação Local após 5 segundos
      await Notifications.scheduleNotificationAsync({
        content: {
          title: '🌱 Ponto EcoRota Registrado!',
          body: `Coleta "${tituloPonto.trim()}" (${pesoNumerico} kg) salva com sucesso.`,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: 5,
          channelId: 'ecorota-channel',
        },
      });

      Alert.alert('Sucesso', 'Ponto ecológico registrado no SQLite!');
      setTituloPonto('');
      setPesoKg('');
      setTipoResiduo('');
      setImagemUri(null);
      await carregarRegistros();
    } catch (e) {
      console.error('Erro ao salvar:', e);
      Alert.alert('Erro', 'Falha ao gravar registro no banco.');
    }
  }

  // SQLite: UPDATE
  async function handleAlternarStatus(item: RegistroEco) {
    if (!db) return;
    const novoStatus = item.status === 'Aguardando Coleta' ? 'Coletado ✅' : 'Aguardando Coleta';
    try {
      await db.runAsync('UPDATE coletas SET status = ? WHERE id = ?;', [novoStatus, item.id]);
      await carregarRegistros();
    } catch (e) {
      console.error(e);
    }
  }

  // SQLite: DELETE
  async function handleDeletar(id: number) {
    if (!db) return;
    try {
      await db.runAsync('DELETE FROM coletas WHERE id = ?;', [id]);
      await carregarRegistros();
    } catch (e) {
      console.error(e);
    }
  }

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#16A34A" />
        <Text style={{ marginTop: 10 }}>Carregando EcoRota (SQLite + Sensores)...</Text>
      </View>
    );
  }

  const activeTheme = isDarkMode ? darkTheme : lightTheme;

  return (
    <ScrollView contentContainerStyle={[styles.container, activeTheme.container]}>
      {/* Cabeçalho com Perfil (AsyncStorage) e Tema */}
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, activeTheme.text]}>EcoRota ♻️</Text>
          {editandoNome ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 4 }}>
              <TextInput
                style={[styles.inputInline, activeTheme.input]}
                value={nomeAgente}
                onChangeText={setNomeAgente}
                placeholder="Seu nome"
              />
              <TouchableOpacity style={styles.btnSmall} onPress={salvarNomeUsuario}>
                <Text style={styles.btnActionText}>OK</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity onPress={() => setEditandoNome(true)}>
              <Text style={activeTheme.subText}>Olá, {nomeAgente} ✏️ (Toque para editar)</Text>
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.themeToggle}>
          <Text style={activeTheme.subText}>{isDarkMode ? 'Dark' : 'Light'}</Text>
          <Switch value={isDarkMode} onValueChange={toggleTheme} />
        </View>
      </View>

      {/* Card de Telemetria em Tempo Real */}
      <View style={[styles.card, activeTheme.card]}>
        <Text style={[styles.cardTitle, activeTheme.text]}>📡 Telemetria & Sensores Ativos</Text>
        <Text style={activeTheme.subText}>
          📍 GPS: {location ? `${location.coords.latitude.toFixed(5)}, ${location.coords.longitude.toFixed(5)}` : 'Buscando satélites...'}
        </Text>
        <Text style={activeTheme.subText}>{statusMovimento}</Text>
      </View>

      {/* Formulário de Cadastro */}
      <View style={[styles.card, activeTheme.card]}>
        <Text style={[styles.cardTitle, activeTheme.text]}>📍 Registrar Ponto de Coleta</Text>
        <TextInput
          style={[styles.input, activeTheme.input]}
          placeholder="Local / Referência (ex: Praça Central)"
          placeholderTextColor="#94A3B8"
          value={tituloPonto}
          onChangeText={setTituloPonto}
        />
        <TextInput
          style={[styles.input, activeTheme.input]}
          placeholder="Peso estimado em kg (ex: 4.5)"
          keyboardType="numeric"
          placeholderTextColor="#94A3B8"
          value={pesoKg}
          onChangeText={setPesoKg}
        />
        <TextInput
          style={[styles.input, activeTheme.input]}
          placeholder="Tipo de resíduo (ex: Plástico, Eletrônicos, Vidro)"
          placeholderTextColor="#94A3B8"
          value={tipoResiduo}
          onChangeText={setTipoResiduo}
        />

        <TouchableOpacity style={styles.btnCamera} onPress={fotografarEvidencia}>
          <Text style={styles.btnText}>📷 {imagemUri ? 'Foto Capturada (Trocar)' : 'Fotografar Ponto de Coleta'}</Text>
        </TouchableOpacity>

        {imagemUri && <Image source={{ uri: imagemUri }} style={styles.preview} />}

        <TouchableOpacity style={styles.btnSave} onPress={handleSalvarRegistro}>
          <Text style={styles.btnText}>💾 Salvar no SQLite + Notificar (5s)</Text>
        </TouchableOpacity>
      </View>

      {/* Lista de Registros SQLite */}
      <Text style={[styles.sectionTitle, activeTheme.text]}>
        Histórico de Coletas ({registros.length})
      </Text>

      {registros.map((item) => (
        <View key={item.id} style={[styles.itemRow, activeTheme.card]}>
          {item.imagem_uri && <Image source={{ uri: item.imagem_uri }} style={styles.thumb} />}
          <View style={{ flex: 1, marginLeft: item.imagem_uri ? 10 : 0 }}>
            <Text style={[styles.itemTitle, activeTheme.text]}>
              {item.titulo_ponto} ({item.peso_kg} kg)
            </Text>
            <Text style={activeTheme.subText}>♻️ {item.tipo_residuo}</Text>
            <Text style={activeTheme.subText}>📍 {item.latitude.toFixed(4)}, {item.longitude.toFixed(4)}</Text>
            <Text style={activeTheme.subText}>{item.status_movimento}</Text>
            <Text style={activeTheme.subText}>📅 {item.data_hora} | {item.status}</Text>
          </View>
          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.btnAction, item.status === 'Aguardando Coleta' ? styles.btnDone : styles.btnActive]}
              onPress={() => handleAlternarStatus(item)}
            >
              <Text style={styles.btnActionText}>
                {item.status === 'Aguardando Coleta' ? 'Coletar' : 'Reabrir'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.btnDelete} onPress={() => handleDeletar(item.id)}>
              <Text style={styles.btnActionText}>Excluir</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  centerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  container: { padding: 20, paddingTop: 50, paddingBottom: 40 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 15 },
  title: { fontSize: 26, fontWeight: 'bold' },
  themeToggle: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  card: { padding: 14, borderRadius: 10, marginBottom: 15 },
  cardTitle: { fontWeight: 'bold', marginBottom: 10, fontSize: 16 },
  input: { borderWidth: 1, borderRadius: 8, padding: 10, marginBottom: 10 },
  inputInline: { borderWidth: 1, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, flex: 1, marginRight: 6 },
  btnSmall: { backgroundColor: '#16A34A', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6 },
  btnCamera: { backgroundColor: '#0284C7', padding: 12, borderRadius: 8, alignItems: 'center', marginBottom: 10 },
  btnSave: { backgroundColor: '#16A34A', padding: 14, borderRadius: 8, alignItems: 'center', marginTop: 5 },
  btnText: { color: '#FFFFFF', fontWeight: 'bold' },
  preview: { width: '100%', height: 150, borderRadius: 8, marginBottom: 10 },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 10 },
  itemRow: { flexDirection: 'row', padding: 10, borderRadius: 8, marginBottom: 10, alignItems: 'center' },
  thumb: { width: 55, height: 55, borderRadius: 6 },
  itemTitle: { fontWeight: 'bold', fontSize: 15 },
  actions: { gap: 6 },
  btnAction: { paddingVertical: 6, paddingHorizontal: 8, borderRadius: 4, alignItems: 'center' },
  btnDone: { backgroundColor: '#16A34A' },
  btnActive: { backgroundColor: '#D97706' },
  btnDelete: { backgroundColor: '#DC2626', paddingVertical: 6, paddingHorizontal: 8, borderRadius: 4, alignItems: 'center' },
  btnActionText: { color: '#FFFFFF', fontSize: 11, fontWeight: 'bold' },
});

const lightTheme = StyleSheet.create({
  container: { backgroundColor: '#F0FDF4' },
  text: { color: '#0F172A' },
  subText: { color: '#475569', fontSize: 12, marginTop: 2 },
  card: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#BBF7D0' },
  input: { borderColor: '#CBD5E1', color: '#0F172A', backgroundColor: '#F8FAFC' },
});

const darkTheme = StyleSheet.create({
  container: { backgroundColor: '#090D16' },
  text: { color: '#F8FAFC' },
  subText: { color: '#94A3B8', fontSize: 12, marginTop: 2 },
  card: { backgroundColor: '#111827', borderWidth: 1, borderColor: '#1F2937' },
  input: { borderColor: '#374151', color: '#F8FAFC', backgroundColor: '#090D16' },
});