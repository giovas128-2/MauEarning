import { StyleSheet, Text, View } from 'react-native';

export default function Nallely() {
  return (
    <View>
      <Text style={styles.name}>Valentina</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  name: {
    color: '#07d4f4',
    fontSize: 50,
  },
});