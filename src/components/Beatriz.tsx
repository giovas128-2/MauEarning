import {StyleSheet, Text, View } from 'react-native';

export default function Nallely() {
  return (
    <View>
      <Text style={styles.name}>Beatriz</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  name: {
    color: '#f4e407',
    fontSize: 50,
  },
});