import { StyleSheet, Text, View } from 'react-native';

export default function Nallely() {
  return (
    <View>
      <Text style={styles.name}>Dafne</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  name: {
    color: '#00ff99',
    fontSize: 50,
  },
});
