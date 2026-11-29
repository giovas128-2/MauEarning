import {StyleSheet, Text, View } from 'react-native';

export default function Nallely() {
  return (
    <View>
      <Text style={styles.name}>Nallely</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  name: {
    color: '#ff00d0',
    fontSize: 50,
  },
});